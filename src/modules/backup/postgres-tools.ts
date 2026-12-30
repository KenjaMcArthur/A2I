import { spawn } from "node:child_process";
import { BackupError } from "./settings";

/**
 * PostgreSQL's own backup programs, pg_dump and pg_restore. On Kenja's PC they live inside the Docker container that
 * runs the database, so nothing extra is installed and their version always matches. A2IK_PG_TOOLS=local uses
 * programs installed on the computer instead (the development container has no Docker).
 * Programs are started with a list of arguments, never a command line, so no value can be run as a command.
 */
const CONTAINER = "a2ik-db";

function command(tool: "pg_dump" | "pg_restore", databaseUrl: string, args: string[]) {
  const url = new URL(databaseUrl);
  const user = decodeURIComponent(url.username);
  const database = url.pathname.slice(1);
  if (process.env.A2IK_PG_TOOLS === "local") {
    const connect = ["--host", url.hostname, "--port", url.port || "5432", "--username", user, "--dbname", database];
    return { program: tool, args: [...connect, ...args], env: { ...process.env, PGPASSWORD: decodeURIComponent(url.password) } };
  }
  return { program: "docker", args: ["exec", "-i", CONTAINER, tool, "--username", user, "--dbname", database, ...args], env: process.env };
}

function run(tool: "pg_dump" | "pg_restore", databaseUrl: string, args: string[], input?: Buffer): Promise<Buffer> {
  const c = command(tool, databaseUrl, args);
  return new Promise((resolve, reject) => {
    const child = spawn(/*turbopackIgnore: true*/ c.program, c.args, { env: c.env, windowsHide: true });
    const out: Buffer[] = [];
    let problem = "";
    child.stdout.on("data", (part: Buffer) => out.push(part));
    child.stderr.on("data", (part: Buffer) => (problem = (problem + part.toString("utf8")).slice(0, 2000)));
    child.stdin.on("error", () => {}); // the program stopped early; its exit code below says why
    child.on("error", () => reject(new BackupError(`${c.program} couldn't be started. Check that Docker Desktop is running.`)));
    child.on("close", (code) => {
      if (code === 0) return resolve(Buffer.concat(out));
      console.error(`${tool} failed: ${problem}`); // details for the A2IK window, not for the page
      reject(new BackupError(`The database tool ${tool} failed. Check that Docker Desktop is running; the A2IK window shows the details.`));
    });
    child.stdin.end(input);
  });
}

/** The whole database as one compressed file, as it was at the given snapshot. */
export const dumpDatabase = (databaseUrl: string, snapshot: string) => run("pg_dump", databaseUrl, ["--format=custom", "--no-owner", `--snapshot=${snapshot}`]);

/** Load a dump into an empty database. All or nothing: any error leaves the database empty. */
export const restoreDatabase = (databaseUrl: string, dump: Buffer) => run("pg_restore", databaseUrl, ["--no-owner", "--single-transaction", "--exit-on-error"], dump);
