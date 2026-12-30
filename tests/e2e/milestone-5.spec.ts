import "dotenv/config";
import { execSync } from "node:child_process";
import path from "node:path";
import { signIn, openStudio } from "./helpers";
import { expect, test, type Page } from "@playwright/test";

const DOCS = path.join(process.cwd(), "test-data/project-atlas/synthetic-documents");
const CODE_NAME = "Project Atlas Growth";

async function upload(page: Page, title: string, file: string) {
  await page.getByLabel("Document title").fill(title);
  await page.getByLabel(/PDF, Word or Excel file/).setInputFiles(path.join(DOCS, file));
  await page.getByRole("button", { name: "Upload" }).click();
  await expect(page.getByText(`Uploaded "${title}".`)).toBeVisible();
}

type Case = { oneOff: number; months: number; recurring: number; benefit: number; start: number; ramp: number };

/** Fill the opportunity form: one case for all three scenarios except the annual benefit. */
async function propose(page: Page, o: { type: string; title: string; target: string; c: Case; benefits: [number, number, number]; quote?: string }) {
  await page.getByRole("button", { name: "Add an opportunity" }).click();
  await page.getByLabel("Initiative type").selectOption({ label: o.type });
  await page.getByLabel("Linked to (approved thesis item or finding)").selectOption({ label: "Thesis: Protect the customer base" });
  await page.getByLabel("Title", { exact: true }).fill(o.title);
  await page.getByLabel("Description").fill("From the synthetic growth workshop note");
  await page.getByLabel("Benefit comes from (customer group or cost line)").fill(o.target);
  const rows = [["Downside", o.benefits[0]], ["Base", o.benefits[1]], ["Upside", o.benefits[2]]] as const;
  for (const [s, benefit] of rows) {
    await page.getByLabel(`${s} One-off cost (£)`).fill(String(o.c.oneOff));
    await page.getByLabel(`${s} Spent over (months)`).fill(String(o.c.months));
    await page.getByLabel(`${s} Recurring cost (£ a year)`).fill(String(o.c.recurring));
    await page.getByLabel(`${s} Annual benefit (£ at full run-rate)`).fill(String(benefit));
    await page.getByLabel(`${s} Benefit starts (month)`).fill(String(o.c.start));
    await page.getByLabel(`${s} Months to full run-rate`).fill(String(o.c.ramp));
    await page.getByLabel(`${s} assumptions`).fill("Management workshop estimate");
  }
  if (o.quote) {
    await page.getByRole("combobox", { name: "Document" }).selectOption({ label: "Growth workshop" });
    await page.getByLabel("Quote").fill(o.quote);
  }
  await page.getByRole("button", { name: "Propose opportunity" }).click();
}

test("growth opportunities, business cases, overlaps, the investment envelope, the cost and resource gate, the six-month roadmap and slides 19 to 24", async ({ page, browser }) => {
  test.setTimeout(240_000);

  // Setup: approved revenue and gross profit (for the margin), an approved thesis objective and a generated plan.
  await signIn(page);
  await page.goto("/acquisitions/new");
  await page.getByLabel("Code name").fill(CODE_NAME);
  await page.getByLabel("Sector").fill("HR & Payroll Software");
  await page.getByRole("button", { name: "Create acquisition" }).click();
  await expect(page.getByRole("heading", { name: "Documents", exact: true })).toBeVisible();
  const base = page.url().replace(/\/documents$/, "");

  await upload(page, "Financial pack", "03-financial-pack.xlsx");
  // Spreadsheets are read by code as soon as they're uploaded; no AI is used.
  await page.getByRole("listitem").filter({ hasText: "03-financial-pack.xlsx" }).getByRole("link", { name: /^Review \d+ facts?$/ }).click();
  await expect(page.getByText(/No AI was used/)).toBeVisible();
  for (const key of ["revenue", "gross_profit"]) {
    const fact = page.getByTestId(`fact-${key}`).filter({ hasText: "FY2025" });
    await fact.getByRole("button", { name: "Approve", exact: true }).click();
    await expect(fact).toContainText("Approved by");
  }

  await page.goto(`${base}/documents`);
  await upload(page, "Investment thesis", "05-investment-thesis.docx");
  await upload(page, "DD notes", "06-dd-findings-notes.docx");
  await page.getByRole("link", { name: "Business Analysis" }).click();
  await page.getByRole("button", { name: "Propose from documents" }).click();
  await expect(page.getByText(/^Proposed from:/)).toBeVisible();
  const objective = page.getByTestId("thesis-item").filter({ hasText: "Protect the customer base" });
  await objective.getByRole("button", { name: "Approve Protect the customer base" }).click();
  await expect(objective).toContainText("Approved");

  await page.goto(`${base}/documents`);
  await upload(page, "Growth workshop", "08-growth-workshop-notes.docx");

  await page.goto(`${base}/integration?tab=plan`);
  await page.getByRole("button", { name: "Generate plan from approved records" }).click();
  await expect(page.getByText(/Plan generated from approved records/)).toBeVisible();

  // 1. Value Creation is built; margin comes from approved facts.
  await page.getByRole("link", { name: "Value Creation" }).click();
  await expect(page.getByRole("heading", { name: "Value Creation", level: 1 })).toBeVisible();
  await expect(page.getByText(/approved gross margin of 73%/)).toBeVisible();

  // 2. A quote that isn't in the document is refused; a real one is checked and kept.
  const automation = {
    type: "Process automation",
    title: "Automate monthly reporting",
    target: "Finance contractor",
    c: { oneOff: 35000, months: 3, recurring: 6000, benefit: 0, start: 4, ramp: 0 },
    benefits: [18000, 24000, 30000] as [number, number, number],
  };
  await propose(page, { ...automation, quote: "Automation would save a million pounds." });
  await expect(page.getByText(/wasn't found/)).toBeVisible();
  await page.getByLabel("Quote").fill("Automating the reporting pack would remove £24,000 a year of contractor cost.");
  await page.getByRole("button", { name: "Propose opportunity" }).click();
  const g1 = page.getByTestId("opportunity-G-01");
  await expect(g1).toContainText("Automate monthly reporting");
  await expect(g1).toContainText("Proposed");

  // The business case figures come from the tested finance engine (hand-worked in the answer key).
  await g1.locator("summary").click();
  const case1 = g1.getByRole("table", { name: "Business case for G-01" });
  await expect(case1.getByRole("row").filter({ hasText: "Base" })).toContainText("Month 27");
  await expect(case1.getByRole("row").filter({ hasText: "Base" })).toContainText("28.2%");
  await expect(case1.getByRole("row").filter({ hasText: "Base" })).toContainText("£18,000");
  await expect(g1).toContainText("quote checked against the document");

  // 3. Two revenue initiatives from the same customer group are flagged as overlapping.
  await propose(page, {
    type: "Pricing and packaging",
    title: "Align legacy contract prices at renewal",
    target: "Legacy customers",
    c: { oneOff: 8000, months: 1, recurring: 0, benefit: 0, start: 4, ramp: 12 },
    benefits: [36000, 60000, 72000],
  });
  await expect(page.getByTestId("opportunity-G-02")).toBeVisible();
  await propose(page, {
    type: "Customer retention",
    title: "Keep small legacy customers through the cloud move",
    target: "legacy customers ",
    c: { oneOff: 20000, months: 3, recurring: 15000, benefit: 0, start: 2, ramp: 3 },
    benefits: [25000, 50000, 70000],
  });
  await expect(page.getByTestId("opportunity-G-03")).toBeVisible();

  await page.goto(`${base}/value-creation?tab=prioritisation`);
  await expect(page.getByRole("table", { name: "Opportunity ranking" })).toContainText("G-03");
  await expect(page.getByRole("img", { name: "Value against effort chart" })).toBeVisible();
  const overlap = page.getByTestId("overlap-1");
  await expect(overlap).toContainText("Needs a decision.");
  const decision = overlap.getByRole("form", { name: "Overlap decision for G-03" });
  await decision.getByLabel("Why? (kept in the audit trail)").fill("The price rise already assumes these customers stay");
  await decision.getByRole("button", { name: "Save" }).click();
  await expect(overlap).toContainText("Decided.");
  await expect(overlap).toContainText("G-03: benefit left out of the totals");

  // 4. The Integration Manager can't approve; the cost and resource gate waits for the envelope.
  await page.goto(`${base}/value-creation?tab=economics`);
  await expect(page.getByText("Only the Portfolio Director sets the contingency and approves the envelope.")).toBeVisible();
  await expect(page.getByRole("list", { name: "Envelope problems" })).toContainText("3 opportunities await a decision.");
  await page.goto(`${base}/integration?tab=approval`);
  await expect(page.getByTestId("gate-6")).toContainText("hasn't approved the investment envelope");

  // 5. The Portfolio Director approves the opportunities and then the envelope.
  execSync(`pnpm exec tsx scripts/demo-add-director.ts "${CODE_NAME}"`, { env: { ...process.env, DATABASE_URL: process.env.DATABASE_URL_TEST } });
  const pdContext = await browser.newContext();
  const pd = await pdContext.newPage();
  await signIn(pd, "portfolio.director@northbridge.example");
  await pd.goto(`${base}/value-creation`);
  for (const ref of ["G-01", "G-02", "G-03"]) {
    const item = pd.getByTestId(`opportunity-${ref}`);
    await item.locator("summary").click();
    await item.getByRole("button", { name: `Approve ${ref}` }).click();
    await expect(item).toContainText("Approved");
  }
  await pd.goto(`${base}/value-creation?tab=economics`);
  const totals = pd.getByLabel("Envelope totals");
  await expect(totals).toContainText("£63,000"); // growth one-off: 35,000 + 8,000 + 20,000
  await expect(totals).toContainText("£67,800"); // benefit: 24,000 + 60,000 × 73%; G-03 left out
  await pd.getByRole("button", { name: "Approve the investment envelope" }).click();
  await expect(pd.getByTestId("envelope-status")).toContainText("Approved: last approved by");

  await pd.goto(`${base}/integration?tab=approval`);
  await expect(pd.getByTestId("gate-6")).not.toContainText("investment envelope");

  // 6. Six-month roadmap: thesis coverage, timing and dependencies (loops refused).
  await pd.goto(`${base}/value-creation?tab=roadmap`);
  await expect(pd.getByTestId("thesis-coverage")).toHaveText("1 of 1 objectives addressed.");
  const r1 = pd.getByTestId("roadmap-G-01");
  await expect(r1).toContainText("Quick win (within the first 100 days)");
  await r1.getByLabel("First day").fill("101");
  await r1.getByLabel("Last day").fill("140");
  await r1.getByRole("button", { name: "Save timing" }).click();
  await expect(r1).toContainText("Days 101 to 180");
  await expect(r1).toContainText("Day 101 to Day 140 (set by a person)");
  const r3 = pd.getByTestId("roadmap-G-03");
  await r3.getByLabel("Add a prerequisite for G-03").selectOption({ label: "Initiative: G-01 Automate monthly reporting" });
  await r3.getByRole("button", { name: "Add" }).click();
  await expect(r3.getByText(/before its prerequisite ends/)).toBeVisible(); // G-03 starts on Day 1: flagged, not refused
  await r1.getByLabel("Add a prerequisite for G-01").selectOption({ label: "Initiative: G-03 Keep small legacy customers through the cloud move" });
  await r1.getByRole("button", { name: "Add" }).click();
  await expect(r1.getByText(/would create a loop/)).toBeVisible();

  // 7. Slides 19 to 24 read the approved envelope, opportunities and roadmap.
  const envelope = await openStudio(pd, base, 24);
  await expect(envelope.getByLabel("Title for slide 24")).toHaveValue(/total investment for/);
  await expect(envelope).toContainText("£63,000");
  await expect((await openStudio(pd, base, 22)).getByLabel("Title for slide 22")).toHaveValue(/2 quick wins in the first 100 days and 1 initiative running to Day 180/);
  await expect(await openStudio(pd, base, 23)).toContainText("Month 27 · ROI 28.2%");
  // Milestone 7: slide 25 lists the approvals, and slide 1 summarises the deck.
  await expect(await openStudio(pd, base, 25)).toContainText(/Investment envelope\s*Approved on/);
  await expect((await openStudio(pd, base, 1)).getByLabel("Title for slide 1")).toHaveValue(/slides fully approved/);
  await expect(pd.getByText("Executive deck: 27 slides")).toBeVisible();

  // 8. A change to what the envelope covers needs approval again.
  await pd.goto(`${base}/value-creation?tab=economics`);
  await pd.getByLabel("Contingency on one-off costs (%)").fill("15");
  await pd.getByRole("button", { name: "Save contingency" }).click();
  await expect(pd.getByTestId("envelope-status")).toContainText("Changed since approval");
  await pdContext.close();
});
