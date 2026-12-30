import "dotenv/config";
import { execSync } from "node:child_process";
import path from "node:path";
import { signIn, openStudio } from "./helpers";
import { expect, test, type Page } from "@playwright/test";

const DOCS = path.join(process.cwd(), "test-data/project-atlas/synthetic-documents");
const CODE_NAME = "Project Atlas Closing";

async function upload(page: Page, title: string, file: string) {
  await page.getByLabel("Document title").fill(title);
  await page.getByLabel(/PDF, Word or Excel file/).setInputFiles(path.join(DOCS, file));
  await page.getByRole("button", { name: "Upload" }).click();
  await expect(page.getByText(`Uploaded "${title}".`)).toBeVisible();
}

test("obligations, Day 1 readiness, milestones, date changes, handover, risk acceptance, gates and integration slides", async ({ page, browser }) => {
  test.setTimeout(240_000);

  // Setup: an acquisition with the draft SPA extract and an approved risk.
  await signIn(page);
  await page.goto("/acquisitions/new");
  await page.getByLabel("Code name").fill(CODE_NAME);
  await page.getByLabel("Sector").fill("HR & Payroll Software");
  await page.getByRole("button", { name: "Create acquisition" }).click();
  await expect(page.getByRole("heading", { name: "Documents", exact: true })).toBeVisible();
  const base = page.url().replace(/\/documents$/, "");

  // 1. Deal milestones are recorded on the overview (A2IK records them; it never executes the transaction).
  await page.goto(`${base}?view=summary`);
  await page.getByLabel("Milestone").selectOption({ label: "SPA signed" });
  await page.getByLabel("Date it happened").fill("2027-02-15");
  await page.getByRole("button", { name: "Record milestone" }).click();
  await expect(page.getByRole("list", { name: "Recorded milestones" })).toContainText("SPA signed: 15 Feb 2027");

  await page.goto(`${base}/documents`);
  await upload(page, "Investment thesis", "05-investment-thesis.docx");
  await upload(page, "DD notes", "06-dd-findings-notes.docx");
  await upload(page, "Draft SPA", "07-draft-spa-extract.docx");
  await page.getByRole("link", { name: "Business Analysis" }).click();
  await page.getByRole("button", { name: "Propose from documents" }).click();
  await expect(page.getByText(/^Proposed from:/)).toBeVisible();
  await page.getByRole("link", { name: "Findings and risks" }).click();
  await page.getByRole("button", { name: /^Approve Loss of key customer/ }).click();
  await expect(page.getByTestId("risk").first()).toContainText("Approved");

  // 2. Obligations: proposed from the SPA with checked quotes; a person validates or corrects each one.
  await page.getByRole("link", { name: "Obligations" }).click();
  await page.getByRole("combobox", { name: "Document" }).selectOption({ label: "Draft SPA" });
  await page.getByRole("button", { name: "Propose obligations" }).click();
  await expect(page.getByText("10 obligations proposed. Validate each one.")).toBeVisible();
  await page.getByRole("button", { name: "Validate Calder Logistics consent to change of control" }).click();
  const consent = page.getByTestId("obligation").filter({ hasText: "Calder Logistics consent to change of control" });
  await expect(consent).toContainText("Validated");
  const accounts = page.getByTestId("obligation").filter({ hasText: "Agree completion accounts" });
  await accounts.getByRole("button", { name: "Change deadline or owner" }).click();
  await accounts.getByLabel(/^Deadline/).fill("45");
  await accounts.getByLabel("Why the change? (kept in the audit trail)").fill("Group finance needs 45 days");
  await accounts.getByRole("button", { name: "Save and validate" }).click();
  await expect(accounts).toContainText("Changed on validation: Group finance needs 45 days");
  await expect(accounts).toContainText("(day 45 from completion)");

  // 3. Validated obligations become plan activities ending on their deadline.
  await page.goto(`${base}/integration?tab=plan`);
  await page.getByLabel("Expected completion (Day 1)").fill("2027-03-31");
  await page.getByRole("button", { name: "Save date" }).click();
  await expect(page.getByText("31 Mar 2027").first()).toBeVisible();
  await page.getByRole("button", { name: "Generate plan from approved records" }).click();
  await expect(page.getByText(/Plan generated from approved records/)).toBeVisible();
  const timeline = page.getByRole("list", { name: "Plan timeline" });
  await expect(timeline).toContainText("Meet obligation: Calder Logistics consent to change of control");
  await expect(timeline).toContainText("Meet obligation: Agree completion accounts");
  await expect(timeline).not.toContainText("Meet obligation: Optional management incentive plan"); // not validated

  // 4. Moving completion once a plan exists proposes new dates; nothing moves until a person accepts.
  await page.getByLabel("Expected completion (Day 1)").fill("2027-04-14");
  await page.getByRole("button", { name: "Save date" }).click();
  await expect(page.getByText(/so the new completion date is proposed/)).toBeVisible();
  await expect(page.getByText("Completion date change proposed")).toBeVisible();
  await page.getByRole("button", { name: "Accept new dates" }).click();
  await expect(page.getByText("14 Apr 2027").first()).toBeVisible();
  await expect(page.getByText("Completion date change proposed")).toHaveCount(0);

  // 5. Day 1 readiness: a critical item can't be ready without evidence.
  await page.goto(`${base}/integration?tab=day-1`);
  await page.getByRole("button", { name: "Start the Day 1 checklist" }).click();
  await expect(page.getByText(/^14\s*Items$/).or(page.getByText("14 Items"))).toBeVisible();
  await expect(page.getByTestId(/^readiness-D1-/)).toHaveCount(14);
  const bank = page.getByTestId("readiness-D1-BNK-01");
  await bank.getByRole("button", { name: /^Update Bank mandates/ }).click();
  await bank.getByLabel("Status").selectOption({ label: "Ready" });
  await bank.getByRole("button", { name: "Save" }).click();
  await expect(bank.getByRole("alert")).toContainText(/evidence/i);
  await bank.getByLabel("Evidence (what shows it is ready)").fill("Bank confirmation letter, synthetic");
  await bank.getByRole("button", { name: "Save" }).click();
  await expect(bank).toContainText("Evidence: Bank confirmation letter, synthetic");

  // 6. The Integration Manager acknowledges the M&A handover, built from approved records only.
  await page.goto(`${base}/integration?tab=handover`);
  await expect(page.getByText(/Loss of key customer relationships/).first()).toBeVisible();
  await expect(page.getByText(/Calder Logistics consent to change of control/).first()).toBeVisible();
  await page.getByRole("button", { name: "Acknowledge handover" }).click();
  await expect(page.getByText(/Acknowledged by .*Nothing has changed since\./)).toBeVisible();

  // 7. Only the Portfolio Director accepts a risk; the gates then show what still blocks approval.
  await page.goto(`${base}/analysis?tab=risks`);
  await expect(page.getByRole("button", { name: /^Accept risk/ })).toHaveCount(0);
  execSync(`pnpm exec tsx scripts/demo-add-director.ts "${CODE_NAME}"`, { env: { ...process.env, DATABASE_URL: process.env.DATABASE_URL_TEST } });
  const pdContext = await browser.newContext();
  const pd = await pdContext.newPage();
  await signIn(pd, "portfolio.director@northbridge.example");
  await pd.goto(`${base}/analysis?tab=risks`);
  await pd.getByRole("button", { name: /^Accept risk Loss of key customer/ }).click();
  await pd.getByLabel("Why accept it? (kept in the audit trail)").fill("Founder retention terms agreed; monitored monthly");
  await pd.getByRole("button", { name: "Accept risk", exact: true }).click();
  await expect(pd.getByText("Accepted by the Portfolio Director").first()).toBeVisible();

  await pd.goto(`${base}/integration?tab=approval`);
  await expect(pd.getByTestId("gate-1")).toContainText("Due diligence questionnaires haven't been started.");
  await expect(pd.getByTestId("gate-2")).not.toContainText("neither a mitigation activity nor acceptance");
  await expect(pd.getByRole("button", { name: "Approve the 100-day plan" })).toBeDisabled();
  await pdContext.close();

  // The handover now says it changed (the risk was accepted after the acknowledgement).
  await page.goto(`${base}/integration?tab=handover`);
  await expect(page.getByText(/The handover has changed since then\./)).toBeVisible();

  // 8. The integration slides read approved records only; the roadmap stays draft until the plan is approved.
  const milestones = await openStudio(page, base, 4);
  await expect(milestones).toContainText("Calder Logistics consent to change of control");
  await expect(milestones).not.toContainText("Optional management incentive plan");
  await expect(await openStudio(page, base, 14)).toContainText("Bank mandates updated");
  const roadmap = await openStudio(page, base, 16);
  await expect(roadmap.getByLabel("Title for slide 16")).toHaveValue(/100-day roadmap/);
  await expect(roadmap).toContainText("Draft: data pending");
  await expect(roadmap).toContainText("Meet obligation: Calder Logistics consent");
});
