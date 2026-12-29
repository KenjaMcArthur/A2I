/**
 * Due diligence completeness (FR-05). Deterministic and tested.
 *
 * A question counts as complete when it is ACCEPTED (answer checked by an Integration Manager or Portfolio
 * Director) or NOT_APPLICABLE. ANSWERED questions are progress, but not complete until someone accepts them.
 * Open critical questions are listed separately because they will block approval gates later (milestone 4).
 */
export type QuestionState = {
  workstream: string;
  priority: "CRITICAL" | "HIGH" | "NORMAL";
  status: "OPEN" | "ANSWERED" | "ACCEPTED" | "NOT_APPLICABLE";
  dueDate?: Date | null;
};

export type Completeness = {
  total: number;
  complete: number;
  answered: number;
  open: number;
  /** Whole percent, rounded down so 99.9% never shows as 100%. null when there are no questions. */
  percent: number | null;
  criticalOutstanding: number;
  overdue: number;
};

export function completeness(questions: QuestionState[], today: Date): Completeness {
  const complete = questions.filter((q) => q.status === "ACCEPTED" || q.status === "NOT_APPLICABLE").length;
  const answered = questions.filter((q) => q.status === "ANSWERED").length;
  const outstanding = questions.filter((q) => q.status === "OPEN" || q.status === "ANSWERED");
  return {
    total: questions.length,
    complete,
    answered,
    open: questions.filter((q) => q.status === "OPEN").length,
    percent: questions.length === 0 ? null : Math.floor((complete / questions.length) * 100),
    criticalOutstanding: outstanding.filter((q) => q.priority === "CRITICAL").length,
    overdue: outstanding.filter((q) => q.dueDate && q.dueDate.getTime() < today.getTime()).length,
  };
}

/** Library questions this acquisition doesn't have yet, for example because it started with an earlier library version. */
export function missingLibraryQuestions<Q extends { key: string; priority: QuestionState["priority"] }>(library: Q[], existingKeys: string[]) {
  const existing = new Set(existingKeys);
  const missing = library.filter((q) => !existing.has(q.key));
  return { total: missing.length, critical: missing.filter((q) => q.priority === "CRITICAL").length };
}

/** Completeness for each workstream, in the order given. */
export function completenessByWorkstream(questions: QuestionState[], workstreams: string[], today: Date) {
  return workstreams.map((ws) => ({ workstream: ws, ...completeness(questions.filter((q) => q.workstream === ws), today) }));
}
