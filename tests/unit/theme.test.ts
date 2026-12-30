import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { COLOURS } from "@/modules/presentation/colours";
import { describe, expect, it } from "vitest";

/** The colour scheme lives in src/app/globals.css alone, so it can be changed in one place (docs/ux/design-system.md). */
const css = readFileSync(path.join(process.cwd(), "src/app/globals.css"), "utf8");
const colours = Object.fromEntries([...css.matchAll(/--color-([a-z0-9-]+): (#[0-9a-f]{6});/g)].map((m) => [m[1], m[2]]));

/** WCAG contrast ratio between two colours: 4.5 or more is readable for normal text. */
function contrast(a: string, b: string): number {
  const light = (hex: string) => {
    const [r, g, bl] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
    return 0.2126 * r + 0.7152 * g + 0.0722 * bl;
  };
  const [hi, lo] = [light(a), light(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

describe("colour scheme", () => {
  it.each([
    ["white", "bar"], ["highlight-ink", "highlight"], ["white", "primary"], ["white", "primary-hover"],
    ["link", "card"], ["link", "surface"], ["link", "tint"], ["ink", "surface"], ["ink-muted", "card"], ["ink-muted", "surface"], ["ink-subtle", "card"], ["ink-subtle", "surface"],
    ["good", "card"], ["warning", "card"], ["warning", "surface"], ["critical", "card"],
    ["white", "good"], ["white", "critical"], ["white", "info"], ["white", "todo"], ["warning-ink", "warning-solid"],
  ])("%s text is readable on %s", (text, background) => {
    expect(contrast(colours[text], colours[background])).toBeGreaterThanOrEqual(4.5);
  });

  it("PowerPoint, Excel and PDF files use the app's colours", () => {
    // If this fails after you change globals.css, copy the new values into src/modules/presentation/colours.ts.
    for (const [name, value] of Object.entries(COLOURS)) expect(`#${value.toLowerCase()}`, name).toBe(colours[name]);
  });

  it("no page or component has a colour of its own", () => {
    const files = ["src/app", "src/components"].flatMap((dir) =>
      readdirSync(path.join(process.cwd(), dir), { recursive: true, encoding: "utf8" }).filter((f) => f.endsWith(".tsx")).map((f) => path.join(dir, f)),
    );
    const own = /#[0-9a-fA-F]{6}\b|\b(?:bg|text|border|ring|fill|stroke|from|via|to|outline|divide|accent)-(?:slate|gray|zinc|navy|teal|blue|red|green|amber|yellow|orange|purple|pink|indigo|black|accent-blue)\b/;
    expect(files.filter((f) => own.test(readFileSync(path.join(process.cwd(), f), "utf8")))).toEqual([]);
  });
});
