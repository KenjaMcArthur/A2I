import suggestedJson from "../../../library/advisor/suggested-questions.v1.json";

/** Shared by the Ask A2IK panel (browser) and the server. Holds no server code. */
export const SUGGESTED_QUESTIONS = suggestedJson.questions as { key: string; text: string }[];

export type HitKind = "fact" | "thesis" | "finding" | "risk" | "maturity" | "dd" | "passage";
export type SourceRef = { key: string; title: string; source: string; href: string };
export type AskResult = {
  question: string;
  mode: "recorded-answer" | "ai-answer" | "search";
  paragraphs: { text: string; sources: SourceRef[] }[];
  uncertainty: string | null;
  hits: (SourceRef & { kind: HitKind; excerpt: string })[];
  note: string | null;
  promptVersion: string | null;
};
