import "dotenv/config";
import { execSync } from "node:child_process";
import path from "node:path";
import { signIn } from "./helpers";
import { expect, test, type Page } from "@playwright/test";

const DOCS = path.join(process.cwd(), "test-data/project-atlas/synthetic-documents");
const CODE_NAME = "Project Atlas Integration";

async function upload(page: Page, title: string, file: string) {
  await page.getByLabel("Document title").fill(title);
  await page.getByLabel(/PDF, Word or Excel file/).setInputFiles(path.join(DOCS, file));
  await page.getByRole("button", { name: "Upload" }).click();
  await expect(page.getByText(`Uploaded "${title}".`)).toBeVisible();
}

test("mandate and operating model are approved by the Portfolio Director, and the 100-day plan is generated and edited", async ({ page, browser }) => {
  test.setTimeout(240_000);

  // Setup through the real pages: approved thesis objective, risk and maturity target (milestone 3).
  await signIn(page);
  await page.goto("/acquisitions/new");
  await page.getByLabel("Code name").fill(CODE_NAME);
  await page.getByLabel("Sector").fill("HR & Payroll Software");
  await page.getByRole("button", { name: "Create acquisition" }).click();
  await expect(page.getByRole("heading", { name: "Acquisition Overview" })).toBeVisible();
  const base = page.url().replace(/\/$/, "");
  await page.getByRole("link", { name: "Go to documents" }).click();
  await upload(page, "Investment thesis", "05-investment-thesis.docx");
  await upload(page, "DD notes", "06-dd-findings-notes.docx");
  await page.getByRole("link", { name: "Business Analysis" }).click();
  await page.getByRole("button", { name: "Propose from documents" }).click();
  await expect(page.getByText("Proposed from: Investment thesis, DD notes.")).toBeVisible();
  await page.getByRole("button", { name: "Approve Protect the customer base" }).click();
  await expect(page.getByTestId("thesis-item").filter({ hasText: "Protect the customer base" })).toContainText("Approved");
  await page.getByRole("link", { name: "Findings and risks" }).click();
  await page.getByRole("button", { name: /^Approve Loss of key customer/ }).click();
  await expect(page.getByTestId("risk").first()).toContainText("Approved");
  await page.getByRole("link", { name: "Maturity" }).click();
  const leadership = page.getByTestId("maturity-WS05");
  await leadership.getByLabel("Target level (set by you)").selectOption("3");
  await leadership.getByLabel(/Why is this target right/).fill("A second-line team is needed before the founders leave");
  await leadership.getByRole("button", { name: "Approve rating and target" }).click();
  await expect(page.getByTestId("maturity-WS05")).toContainText("Target: 3 Established");

  // 1. The Integration Manager proposes the mandate and an operating model decision, but can't approve them.
  await page.getByRole("link", { name: "Integration" }).click();
  await expect(page.getByRole("heading", { name: "Integration" })).toBeVisible();
  await page.getByRole("link", { name: "Mandate" }).click();
  await page.getByLabel(/Monthly management accounts in the group reporting format/).check();
  await page.getByLabel(/keeps its brand, leadership and product decisions/).check();
  await page.getByRole("button", { name: "Propose ticked items" }).click();
  await expect(page.getByText("2 items proposed.")).toBeVisible();
  await expect(page.getByText("Waiting for a Portfolio Director to approve.").first()).toBeVisible();
  await expect(page.getByRole("button", { name: /^Approve/ })).toHaveCount(0);

  await page.getByRole("link", { name: "Operating model" }).click();
  await page.getByRole("button", { name: "Propose operating model for Finance and accounting" }).click();
  await page.getByLabel(/^Align:/).check();
  await page.getByLabel("Decision rights").fill("Local finance lead; group CFO approves spend over £50k");
  await page.getByLabel("Reporting line").fill("Finance lead to group CFO");
  await page.getByLabel("Rationale").fill("Group reporting needs one month-end process.");
  await page.getByRole("button", { name: "Propose", exact: true }).click();
  await expect(page.getByText("Proposed: Align")).toBeVisible();

  // 2. The Portfolio Director (added with the demo helper; there is no team screen yet) approves.
  execSync(`pnpm exec tsx scripts/demo-add-director.ts "${CODE_NAME}"`, { env: { ...process.env, DATABASE_URL: process.env.DATABASE_URL_TEST } });
  const pdContext = await browser.newContext();
  const pd = await pdContext.newPage();
  await signIn(pd, "portfolio.director@northbridge.example");
  await pd.goto(`${base}/integration?tab=mandate`);
  await pd.getByRole("button", { name: /^Approve Monthly management accounts/ }).click();
  await expect(pd.getByText("Approved").first()).toBeVisible();
  await pd.goto(`${base}/integration?tab=operating-model`);
  await pd.getByRole("button", { name: "Approve Finance and accounting operating model" }).click();
  await expect(pd.getByText("Approved: Align")).toBeVisible();
  await pdContext.close();

  // 3. The Integration Manager sets the completion date and generates the plan from approved records only.
  await page.goto(`${base}/integration?tab=plan`);
  await page.getByLabel("Expected completion (Day 1)").fill("2027-03-31");
  await page.getByRole("button", { name: "Save date" }).click();
  await expect(page.getByText("31 Mar 2027").first()).toBeVisible();
  await page.getByRole("button", { name: "Generate plan from approved records" }).click();
  await expect(page.getByText(/Plan generated from approved records: 9 added/)).toBeVisible();
  const timeline = page.getByRole("list", { name: "Plan timeline" });
  await expect(timeline).toContainText("Mitigate risk: Loss of key customer relationships if the CEO steps back");
  await expect(timeline).toContainText("Deliver mandate: Monthly management accounts");
  await expect(timeline).toContainText("Align Finance and accounting with the group standard");
  await expect(timeline).toContainText("Raise Leadership and succession maturity from 1 to 3");
  await expect(timeline).toContainText("Baseline and track objective: Protect the customer base");
  await expect(timeline).not.toContainText("Founder transition shorter"); // proposed, not approved

  // 4. Every generated activity says why it exists.
  const kickoff = page.getByTestId("activity-A-001");
  await kickoff.locator("summary").click();
  await expect(kickoff).toContainText("Why it's here: rule STD-KICKOFF from standard activity");
  const comms = page.getByTestId("activity-A-002");
  await comms.locator("summary").click();
  await expect(comms).toContainText("31 Mar 2027");

  // 5. Dependencies: loops are refused; starting too early is flagged.
  await comms.getByLabel(/Add a prerequisite for/).selectOption({ label: "A-001 Integration kick-off with the acquired leadership team" });
  await comms.getByRole("button", { name: "Add dependency" }).click();
  await expect(comms.getByRole("button", { name: "Remove dependency on A-001" })).toBeVisible();
  await kickoff.getByLabel(/Add a prerequisite for/).selectOption({ label: "A-002 Day 1 announcement to employees, customers and suppliers" });
  await kickoff.getByRole("button", { name: "Add dependency" }).click();
  await expect(kickoff.getByRole("alert")).toContainText("That would create a loop");

  await kickoff.getByRole("button", { name: "Edit A-001" }).click();
  await kickoff.getByLabel("Duration (days)").fill("30");
  await kickoff.getByRole("button", { name: "Save changes" }).click();
  await expect(page.getByText(/1 schedule conflict/)).toBeVisible();
  await expect(page.getByTestId("activity-A-002")).toContainText("Timing conflict");

  // 6. Regenerating keeps the person's edit.
  await page.getByRole("button", { name: "Regenerate from approved records" }).click();
  await expect(page.getByText(/0 added, 8 refreshed, 1 kept as you edited or removed them/)).toBeVisible();
  await expect(page.getByTestId("activity-A-001")).toContainText("Generated, edited");

  // 7. Business Analysis now shows the objective is covered by the plan.
  await page.getByRole("link", { name: "Business Analysis" }).click();
  await expect(page.getByTestId("thesis-item").filter({ hasText: "Protect the customer base" })).toContainText("In the 100-day plan");
});
