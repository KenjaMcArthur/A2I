import { z } from "zod";

/** What a user must provide to create an acquisition workspace (PRD FR-02, minimal). */
export const createAcquisitionSchema = z.object({
  codeName: z.string().trim().min(2, "Enter a code name, e.g. Project Atlas").max(80),
  targetName: z
    .string()
    .trim()
    .max(120)
    .optional()
    .transform((v) => (v ? v : undefined)),
  sector: z.string().trim().min(2, "Enter the sector").max(120),
  country: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z]{2}$/, "Use a two-letter country code, e.g. GB"),
  currency: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z]{3}$/, "Use a three-letter currency code, e.g. GBP"),
});

/** What callers pass in (before cleaning), e.g. targetName may be left out. */
export type CreateAcquisitionInput = z.input<typeof createAcquisitionSchema>;
