/** A growth or economics rule was broken. Shown to the user as-is. */
export class GrowthError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "GrowthError";
  }
}
