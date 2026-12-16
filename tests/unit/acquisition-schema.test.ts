import { describe, expect, it } from "vitest";
import { createAcquisitionSchema } from "@/modules/acquisitions/schema";

const valid = { codeName: "Project Atlas", sector: "HR & Payroll Software", country: "gb", currency: "gbp" };

describe("createAcquisitionSchema", () => {
  it("accepts a valid acquisition and normalises codes to upper case", () => {
    const parsed = createAcquisitionSchema.parse(valid);
    expect(parsed.country).toBe("GB");
    expect(parsed.currency).toBe("GBP");
    expect(parsed.targetName).toBeUndefined();
  });

  it("rejects a currency that is not a three-letter code", () => {
    expect(createAcquisitionSchema.safeParse({ ...valid, currency: "£" }).success).toBe(false);
  });

  it("rejects a missing code name", () => {
    expect(createAcquisitionSchema.safeParse({ ...valid, codeName: " " }).success).toBe(false);
  });
});
