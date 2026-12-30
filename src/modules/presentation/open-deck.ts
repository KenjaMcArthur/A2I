import { spawn } from "node:child_process";
import { mkdir, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { StudioError } from "./studio";

/**
 * "Open in PowerPoint" (decision D-32). A2IK runs on the person's own PC, so the server can save the deck to a
 * folder on that PC and ask Windows to open it with whichever app is set for .pptx files.
 * Safety: the folder comes only from .env, the file name is built by code, and the file is opened by passing its
 * path to Explorer as a plain argument (no command line is put together, so no text can be run as a command).
 */

/** The folder decks are saved in: A2IK_DECK_FOLDER from .env, or "A2IK decks" in the user's folder. */
export function deckFolder(): string {
  const chosen = process.env.A2IK_DECK_FOLDER?.trim();
  if (!chosen) return path.join(/*turbopackIgnore: true*/ os.homedir(), "A2IK decks");
  if (!path.isAbsolute(chosen)) throw new StudioError("A2IK_DECK_FOLDER in .env must be a full path, for example C:\\Users\\you\\A2IK decks.");
  return chosen;
}

/**
 * Can this visitor's deck be opened here? Only when the page was opened on the same PC that runs A2IK
 * (the address is localhost) and that PC is Windows or a Mac. Tests set A2IK_DECK_OPEN=off to save without opening.
 */
export function canOpenHere(host: string | null): boolean {
  const samePc = /^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/i.test(host ?? "");
  return samePc && (process.env.A2IK_DECK_OPEN === "off" || process.platform === "win32" || process.platform === "darwin");
}

/** Save a new file. The "wx" flag makes the write fail if the name exists, so an earlier deck is never replaced. */
export async function saveDeck(file: Buffer, fileName: string): Promise<string> {
  if (!/^[A-Za-z0-9-]+\.pptx$/.test(fileName)) throw new Error("Invalid deck file name");
  const folder = deckFolder();
  const fullPath = path.join(/*turbopackIgnore: true*/ folder, fileName);
  try {
    await mkdir(folder, { recursive: true });
    await writeFile(fullPath, file, { flag: "wx" });
  } catch {
    throw new StudioError(`The deck couldn't be saved in ${folder}. Check that the folder exists and can be written to, or use Download PowerPoint.`);
  }
  return fullPath;
}

/** Ask the PC to open the file with its usual app. Returns false if that couldn't be started. */
export async function openWithDefaultApp(fullPath: string): Promise<boolean> {
  if (process.env.A2IK_DECK_OPEN === "off") return false;
  const program = process.platform === "win32" ? path.join(process.env.SystemRoot ?? "C:\\Windows", "explorer.exe") : "/usr/bin/open";
  return new Promise((resolve) => {
    const child = spawn(/*turbopackIgnore: true*/ program, [fullPath], { detached: true, stdio: "ignore" });
    child.once("error", () => resolve(false));
    child.once("spawn", () => {
      child.unref(); // PowerPoint stays open when A2IK stops
      resolve(true);
    });
  });
}
