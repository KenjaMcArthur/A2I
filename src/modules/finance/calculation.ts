/**
 * Every figure the financial engine produces is a Calculation: the answer plus how it was worked out.
 * The deck and the review screens show the formula and inputs, so a reader can check any number by hand.
 *
 * Product rule 3: financial figures come only from these tested functions, never from AI output.
 */
export type Calculation = {
  metric: string;
  /** null when the figure can't be calculated (for example, growth from a zero base); see `note`. */
  value: number | null;
  unit: "GBP" | "%" | "count";
  formula: string;
  inputs: Record<string, number>;
  note?: string;
};

/**
 * Round half away from zero to a number of decimal places, without binary floating-point surprises
 * (plain Math.round(1.005 * 100) / 100 gives 1 instead of 1.01).
 */
export function round(value: number, decimals = 1): number {
  const sign = value < 0 ? -1 : 1;
  const shifted = Number(`${Math.abs(value)}e${decimals}`);
  return sign * Number(`${Math.round(shifted)}e-${decimals}`);
}

export function requireFinite(name: string, value: number) {
  if (!Number.isFinite(value)) throw new RangeError(`${name} must be a number.`);
}
