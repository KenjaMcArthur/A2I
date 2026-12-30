import { afterEach, describe, expect, it, vi } from "vitest";
import { backupDate, backupFolder, backupName, backupReminder, backupsToRemove, keepDays } from "@/modules/backup/settings";
import { defaultReviewDate, reviewIsDue } from "@/modules/acquisitions/retention";

const day = (text: string) => new Date(`${text}T12:00:00Z`);
const name = (text: string) => backupName(day(text), "ab12");

afterEach(() => vi.unstubAllEnvs());

describe("backup names and pruning", () => {
  it("the name holds the time", () => {
    expect(name("2026-12-30")).toBe("A2IK-backup-2026-12-30-120000-ab12");
    expect(backupDate(name("2026-12-30"))).toEqual(day("2026-12-30"));
    expect(backupDate(`${name("2026-12-30")}.partial`)).toBeNull();
  });

  it("removes only A2IK's own backups that are older than the limit", () => {
    const names = [name("2026-12-30"), name("2026-12-01"), name("2026-11-20"), "Holiday photos", `${name("2026-10-01")}.partial`];
    expect(backupsToRemove(names, day("2026-12-30"), 30)).toEqual([name("2026-11-20")]);
  });

  it("never removes the newest, however old it is", () => {
    expect(backupsToRemove([name("2025-01-01"), name("2025-02-01")], day("2026-12-30"), 30)).toEqual([name("2025-01-01")]);
  });

  it("refuses settings that make no sense", () => {
    vi.stubEnv("A2IK_BACKUP_KEEP_DAYS", "0");
    expect(() => keepDays()).toThrow("whole number");
    vi.stubEnv("A2IK_BACKUP_FOLDER", "backups");
    expect(() => backupFolder()).toThrow("full path");
  });
});

describe("reminders", () => {
  it("asks for a backup after seven days, counted from the first document if there is none", () => {
    expect(backupReminder(null, null, day("2026-12-30"))).toBeNull();
    expect(backupReminder(null, day("2026-12-24"), day("2026-12-30"))).toBeNull();
    expect(backupReminder(null, day("2026-12-23"), day("2026-12-30"))).toContain("no backup yet");
    expect(backupReminder(day("2026-12-20"), day("2026-01-01"), day("2026-12-30"))).toContain("10 days ago");
  });

  it("a deal is due for review from the start of its review date", () => {
    const review = defaultReviewDate(day("2026-12-30"));
    expect(review.toISOString()).toBe("2027-12-30T00:00:00.000Z");
    expect(reviewIsDue(review, day("2027-12-29"))).toBe(false);
    expect(reviewIsDue(review, new Date("2027-12-30T00:00:01Z"))).toBe(true);
    expect(reviewIsDue(null)).toBe(false);
  });
});
