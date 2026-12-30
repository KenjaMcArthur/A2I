import path from "node:path";
import { signIn } from "./helpers";
import { expect, test, type Page } from "@playwright/test";

const IM = path.join(process.cwd(), "test-data/project-atlas/synthetic-documents/02-information-memorandum.pdf");

/** One proposed fact on the review screen, picked by field and visible value. */
const fact = (page: Page, fieldKey: string, text: string) => page.getByTestId(`fact-${fieldKey}`).filter({ hasText: text });

test("upload the Atlas IM, extract facts, review them, and see the approved profile", async ({ page }) => {
  test.setTimeout(120_000);

  await signIn(page);
  // 1. Create the acquisition (its own code name, so it doesn't clash with the milestone 0 test).
  await page.goto("/acquisitions/new");
  await page.getByLabel("Code name").fill("Project Atlas Walkthrough");
  await page.getByLabel("Sector").fill("HR & Payroll Software");
  await page.getByRole("button", { name: "Create acquisition" }).click();
  await expect(page.getByRole("heading", { name: "Documents", exact: true })).toBeVisible();

  // 2. Upload the synthetic Information Memorandum. It is read straight away (recorded AI response in tests).
  await page.getByLabel("Document title").fill("Information Memorandum");
  await page.getByLabel(/PDF, Word or Excel file/).setInputFiles(IM);
  await page.getByRole("button", { name: "Upload" }).click();
  await expect(page.getByText('Uploaded "Information Memorandum".')).toBeVisible();
  await expect(page.getByText("02-information-memorandum.pdf · 8 pages")).toBeVisible();

  // 3. The page says what's next: review the facts found. Nothing is approved automatically.
  await expect(page.getByText(/facts are waiting for your review in 1 document/)).toBeVisible();
  await page.getByRole("link", { name: /^Review Information Memorandum \(\d+\)/ }).click();
  await expect(page.getByRole("heading", { name: "Information Memorandum" })).toBeVisible();
  const awaiting = page.getByText("Awaiting review", { exact: true }).first();
  await expect(awaiting).toBeVisible();
  await expect(page.getByText("Quote found in source").first()).toBeVisible();
  await expect(page.getByText("Approved", { exact: true }).locator("..")).toContainText("0");

  // 4. Conflicts and missing information are shown.
  await expect(fact(page, "employee_count", "62")).toContainText("Conflicting values");
  const missing = page.getByRole("heading", { name: "Missing information" }).locator("..").locator("..");
  await expect(missing).toContainText("Gross profit");
  await expect(missing).toContainText("Information security certification");
  await expect(page.getByText(/Page 7 contains text addressed to automated systems/)).toBeVisible();

  // 5. Review: approve revenue and the CEO, edit one headcount with a reason, reject the other.
  await fact(page, "revenue", "£5,200,000").getByRole("button", { name: "Approve", exact: true }).click();
  await expect(fact(page, "revenue", "£5,200,000")).toContainText("Approved by Alex Morgan");

  await fact(page, "ceo_name", "Daniel Price").getByRole("button", { name: "Approve", exact: true }).click();
  await expect(fact(page, "ceo_name", "Daniel Price")).toContainText("Approved by");

  const headcount = fact(page, "employee_count", "62");
  await headcount.getByRole("button", { name: "Edit and approve" }).click();
  await headcount.getByRole("button", { name: "Save and approve" }).click();
  await expect(page.locator("input:invalid[name=reason]")).toHaveCount(1); // the browser insists on a reason
  await headcount.getByLabel(/Reason for the change/).fill("Confirmed with management in Q&A");
  await headcount.getByRole("button", { name: "Save and approve" }).click();
  await expect(headcount).toContainText("Confirmed with management in Q&A");

  const oldHeadcount = fact(page, "employee_count", "58");
  await oldHeadcount.getByRole("button", { name: "Reject", exact: true }).click();
  await oldHeadcount.getByLabel(/Why is this fact wrong/).fill("Out of date figure");
  await oldHeadcount.getByRole("button", { name: "Reject fact" }).click();
  await expect(oldHeadcount).toContainText("Rejected by Alex Morgan: Out of date figure");

  // 6. The overview profile shows approved facts only, each linked to its source page.
  await page.getByRole("link", { name: "Acquisition Overview" }).click();
  await page.getByRole("navigation", { name: "Overview sections" }).getByRole("link", { name: "Summary" }).click();
  await expect(page.getByTestId("profile-revenue")).toContainText("£5,200,000");
  await expect(page.getByTestId("profile-ceo_name")).toContainText("Daniel Price");
  await expect(page.getByTestId("profile-employee_count")).toContainText("62");
  await expect(page.getByTestId("profile-ebitda")).toHaveCount(0); // proposed, not approved
  await expect(page.getByText("3 of 21 required fields approved")).toBeVisible();
  await expect(page.getByText(/facts awaiting review/)).toBeVisible();
  await expect(page.getByText("9,800,000")).toHaveCount(0); // the planted instruction changed nothing

  await page.getByTestId("profile-revenue").getByRole("link", { name: "Page 4" }).click();
  await expect(page.locator("#page-4 mark").first()).toContainText("GBP 5.2 million");
});
