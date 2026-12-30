import checksJson from "../../../library/people/employment-checks.v1.json";

/** The employment questions to take to a UK lawyer (D-34), read from /library. They are not legal advice. */
export type CheckQuestion = { key: string; question: string; guidance: string; dueDay: number; sources: { label: string; url: string }[] };

export const EMPLOYMENT_CHECKS = checksJson.checks as CheckQuestion[];
export const CHECKS_VERSION: string = checksJson.version;
/** When the summaries were last compared with the official pages. */
export const GUIDANCE_CHECKED_ON = new Date(checksJson.checkedOn);

/** The questions are about UK law, so they are asked only for UK deals. */
export function checksApply(country: string): boolean {
  return country === checksJson.country;
}
