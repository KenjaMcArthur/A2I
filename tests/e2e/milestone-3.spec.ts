import path from "node:path";
import { signIn, dealPath, openExports, openStudio } from "./helpers";
import { expect, test, type Page } from "@playwright/test";

const DOCS = path.join(process.cwd(), "test-data/project-atlas/synthetic-documents");

async function upload(page: Page, title: string, file: string) {
  await page.getByLabel("Document title").fill(title);
  await page.getByLabel(/PDF, Word or Excel file/).setInputFiles(path.join(DOCS, file));
  await page.getByRole("button", { name: "Upload" }).click();
  await expect(page.getByText(`Uploaded "${title}".`)).toBeVisible();
}

test("thesis, risks, maturity and due diligence are proposed, reviewed by a person, asked about, and reach the deck", async ({ page }) => {
  test.setTimeout(180_000);
  await signIn(page);
  await page.goto("/acquisitions/new");
  await page.getByLabel("Code name").fill("Project Atlas Assessment");
  await page.getByLabel("Sector").fill("HR & Payroll Software");
  await page.getByRole("button", { name: "Create acquisition" }).click();
  await expect(page.getByRole("heading", { name: "Documents", exact: true })).toBeVisible();

  await upload(page, "Investment thesis", "05-investment-thesis.docx");
  await upload(page, "DD notes", "06-dd-findings-notes.docx");

  // 1. Propose from documents (recorded AI answers). Nothing is approved automatically.
  await page.getByRole("link", { name: "Business Analysis" }).click();
  await page.getByRole("button", { name: "Propose from documents" }).click();
  await expect(page.getByText("Proposed from: Investment thesis, DD notes.")).toBeVisible();

  // 2. Thesis: approve an objective; objectives are flagged as not yet addressed by a plan.
  const objective = page.getByTestId("thesis-item").filter({ hasText: "Protect the customer base" });
  await expect(objective).toContainText("gross revenue retention of at least 92%");
  await expect(objective).toContainText("Not yet addressed by a plan");
  await objective.getByRole("button", { name: "Approve Protect the customer base" }).click();
  await expect(objective).toContainText("Approved");

  // 3. Risks: scored by code; the reviewer changes the ratings and the score updates.
  await page.getByRole("link", { name: "Findings and risks" }).click();
  await expect(page.getByText(/thresholds are illustrative/)).toBeVisible();
  const top = page.getByTestId("risk").first();
  await expect(top).toContainText("High 20");
  await expect(top).toContainText("4 (likelihood) x 5 (highest impact) = 20");
  await top.getByRole("button", { name: /^Approve Loss of key customer/ }).click();
  await expect(top).toContainText("Approved");

  const coc = page.getByTestId("risk").filter({ hasText: "Large customers may terminate" });
  await expect(coc).toContainText("Medium 12");
  await expect(coc).toContainText("Escalate");
  await coc.getByRole("button", { name: "Change ratings and approve" }).click();
  await coc.getByLabel("Likelihood (1 to 5)").selectOption("4");
  await coc.getByLabel("Financial").selectOption("5");
  await coc.getByLabel(/Reason for the change/).fill("ARR of the three contracts is material");
  await coc.getByRole("button", { name: "Save and approve" }).click();
  await expect(page.getByTestId("risk").filter({ hasText: "Large customers may terminate" })).toContainText("High 20");

  // 4. Maturity: the person sets the target.
  await page.getByRole("link", { name: "Maturity" }).click();
  await expect(page.getByTestId("maturity-WS13")).toContainText("Unknown: insufficient evidence");
  const leadership = page.getByTestId("maturity-WS05");
  await expect(leadership).toContainText("Proposed: 1 Informal");
  await leadership.getByLabel("Target level (set by you)").selectOption("3");
  await leadership.getByLabel(/Why is this target right/).fill("A second-line team is needed before the founders leave");
  await leadership.getByRole("button", { name: "Approve rating and target" }).click();
  await expect(page.getByTestId("maturity-WS05")).toContainText("Target: 3 Established");

  // 5. Due diligence: start, answer, accept; completeness is worked out by code.
  await page.getByRole("link", { name: "Due diligence" }).click();
  await page.getByRole("button", { name: "Start due diligence questionnaires" }).click();
  await expect(page.getByTestId("dd-WS07")).toContainText("0% (0 of 9)");
  await expect(page.getByTestId("dd-WS01")).toContainText("0% (0 of 5)"); // all 16 workstreams
  await page.getByTestId("dd-questions-WS07").locator("summary").click();
  const q = page.getByTestId("question-WS07-02");
  await q.getByRole("button", { name: "Answer" }).click();
  await q.getByLabel("Answer").fill("One misdirected payslip email in August 2025, assessed as not reportable.");
  await q.getByRole("button", { name: "Save answer" }).click();
  await expect(q).toContainText("Answered, awaiting acceptance");
  await q.getByRole("button", { name: "Accept answer" }).click();
  await expect(page.getByTestId("dd-WS07")).toContainText("11% (1 of 9)");

  // 6. Ask A2IK: a suggested question replays the recorded answer only if its sources are approved.
  //    Two cited risks are approved, so it falls back to evidence search with the reason.
  await page.getByRole("button", { name: "Ask A2IK" }).first().click();
  const panel = page.getByRole("complementary", { name: "Ask A2IK" });
  await panel.getByRole("button", { name: "What are the biggest risks?" }).click();
  await expect(panel.getByTestId("ask-answer")).toContainText("aren't approved yet");
  await expect(panel.getByTestId("ask-answer")).toContainText("Risk, high 20: Loss of key customer relationships");
  await panel.getByLabel("Your question").fill("penetration test");
  await panel.getByRole("button", { name: "Ask", exact: true }).click();
  await expect(panel.getByTestId("ask-answer").nth(1)).toContainText("DD notes, Section 4");

  // 7. The deck: risk slide uses approved risks only and stays draft while proposals await review.
  const s9 = await openStudio(page, dealPath(page), 9);
  await expect(s9.getByLabel("Title for slide 9")).toHaveValue("Risk assessment"); // no conclusion title while six risks await review
  await expect(s9).toContainText("Large customers may terminate on change of control");
  await expect(s9).toContainText("Draft: data pending");
  await expect((await openStudio(page, dealPath(page), 10)).getByLabel("Title for slide 10")).toHaveValue(/Due diligence is 1% complete/);
  await openExports(page);
  const download = page.waitForEvent("download");
  await page.getByRole("link", { name: "Download PowerPoint" }).click();
  expect((await download).suggestedFilename()).toBe("Project-Atlas-Assessment-executive-deck.pptx");
});
