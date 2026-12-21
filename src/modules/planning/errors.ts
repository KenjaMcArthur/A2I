/** A planning rule was broken (for example, a dependency loop or approving something already decided). Shown to the user as-is. */
export class PlanningError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "PlanningError";
  }
}
