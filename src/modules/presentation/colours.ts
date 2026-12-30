/**
 * The colours of every exported file (PowerPoint, Canva, Excel and PDF), as six-digit codes without the "#".
 * They are the app's own colours from src/app/globals.css. PowerPoint can't read that file, so the values are
 * repeated here; tests/unit/theme.test.ts fails if the two ever differ.
 */
export const COLOURS = {
  bar: "4A1A45",
  highlight: "FF9ECB",
  primary: "4A1A45",
  link: "7A2470",
  tint: "F4EBF3",
  surface: "F8F5F8",
  line: "E3DBE5",
  ink: "241A26",
  "ink-muted": "5F5463",
  good: "0B7A55",
  warning: "945400",
  "warning-solid": "FFB52E",
  "warning-ink": "2B1C00",
  critical: "C9253F",
  info: "5A4BD1",
  "group-2": "D4568F",
} as const;
