import path from "node:path";
import { expect, test } from "@playwright/test";
import { signIn, openStudio } from "./helpers";

const DOCS = path.join(process.cwd(), "test-data/project-brij/synthetic-documents");
const DIRECTOR = "portfolio.director@northbridge.example";
const LEAD = "functional.lead@northbridge.example";
const EBITDA = "Adjusted EBITDA of £1,394,000 is sustainable";
const FOUNDERS = "Both founders stay for 24 months";
const KEEP = "Keep existing customers";

test("Investment case: lock it, spot Brij's broken assumptions, decide, change the case, keep version 1 and review a target after Day 1", async ({ page }) => {
  test.setTimeout(180_000);
  const signOut = async () => {
    await page.goto("/settings");
    await page.getByRole("button", { name: "Sign out" }).click();
    await expect(page.getByRole("heading", { name: "Sign in" })).toBeVisible();
  };

  // 1. The Integration Manager loads three Brij documents, approves what they say and builds the team.
  await signIn(page);
  await page.goto("/acquisitions/new");
  await page.getByLabel("Code name").fill("Project Case");
  await page.getByLabel("Sector").fill("Retail Software");
  await page.getByRole("button", { name: "Create acquisition" }).click();
  await expect(page.getByRole("heading", { name: "Documents", exact: true })).toBeVisible();
  const base = page.url().replace(/\/documents$/, "");
  const caseTab = `${base}/analysis?tab=case`;
  for (const [title, file] of [["Investment thesis", "03-investment-thesis.docx"], ["Financial due diligence", "09-financial-due-diligence.docx"], ["Management interviews", "14-management-interviews.docx"]]) {
    await page.getByLabel("Document title").fill(title);
    await page.getByLabel(/PDF, Word or Excel file/).setInputFiles(path.join(DOCS, file));
    await page.getByRole("button", { name: "Upload" }).click();
    await expect(page.getByText(`Uploaded "${title}".`)).toBeVisible();
  }
  for (const [person, role] of [[`Sam Patel (${DIRECTOR})`, "Portfolio Director"], [`Ben Okafor (${LEAD})`, "Functional lead"]]) {
    await page.goto(`${base}/team`);
    await page.getByLabel("Person", { exact: true }).selectOption({ label: person });
    await page.getByLabel("Role", { exact: true }).selectOption({ label: role });
    await page.getByRole("button", { name: "Add to team" }).click();
    await expect(page.getByText(new RegExp(`^Added .* as ${role}\\.$`))).toBeVisible();
  }
  await page.goto(`${base}/analysis?tab=thesis`);
  await page.getByRole("button", { name: "Propose from documents" }).click();
  await expect(page.getByTestId("thesis-item").first()).toBeVisible();
  for (const box of await page.getByRole("checkbox").all()) await box.check();
  await page.getByRole("button", { name: /Approve ticked|Approve \d+/ }).first().click();
  await expect(page.getByTestId("thesis-item").filter({ hasText: "Proposed" })).toHaveCount(0);
  await page.goto(`${base}/analysis?tab=risks`);
  const finding = "CTO expects to leave after nine months";
  await page.getByRole("button", { name: `Approve ${finding}`, exact: true }).click();
  await expect(page.getByRole("button", { name: `Approve ${finding}`, exact: true })).toHaveCount(0);

  // 2. Numbers go on one assumption and one objective. Half an entry is refused and nothing typed is lost.
  await page.goto(caseTab);
  await expect(page.getByText("The investment case isn't locked yet")).toBeVisible();
  await page.getByRole("button", { name: `Set number for ${EBITDA}` }).click();
  let form = page.getByRole("form", { name: `Set number for ${EBITDA}` });
  await form.getByLabel("Number assumed").fill("1,394,000");
  await form.getByLabel("Minimum or maximum").selectOption({ label: "At least" });
  await form.getByRole("button", { name: "Save" }).click();
  await expect(form.getByRole("alert")).toContainText("what the number counts");
  await expect(form.getByLabel("Number assumed")).toHaveValue("1,394,000");
  await form.getByLabel("Figure to compare with").selectOption({ label: "Supported adjusted EBITDA" });
  await form.getByRole("button", { name: "Save" }).click();
  const ebitda = page.getByTestId("case-item").filter({ hasText: EBITDA });
  await expect(ebitda).toContainText("Supported adjusted EBITDA: at least £1,394,000");
  await page.getByRole("button", { name: `Set target for ${KEEP}` }).click();
  form = page.getByRole("form", { name: `Set target for ${KEEP}` });
  await form.getByLabel("Figure to compare with").selectOption({ label: "Gross revenue retention (GRR)" });
  await form.getByLabel("Minimum or maximum").selectOption({ label: "At least" });
  await form.getByLabel("Starting value").fill("89");
  await form.getByLabel("Target", { exact: true }).fill("92");
  await form.getByLabel("Target date").fill("2028-06-30");
  await form.getByLabel("Owner").selectOption({ label: "Ben Okafor" });
  await form.getByRole("button", { name: "Save" }).click();
  await expect(page.getByTestId("case-item").filter({ hasText: KEEP })).toContainText("from 89% to at least 92% by 30 Jun 2028");

  // 3. Investment approval is recorded; the Portfolio Director finds the lock waiting in My actions.
  await page.goto(`${base}?view=summary`);
  await page.getByRole("combobox", { name: /milestone/i }).selectOption({ label: "Investment approval" });
  await page.locator("input[type=date]").last().fill("2026-12-15");
  await page.getByRole("button", { name: "Record milestone" }).click();
  await expect(page.getByRole("list", { name: "Recorded milestones" })).toContainText("Investment approval");
  await signOut();
  await signIn(page, DIRECTOR);
  await page.getByRole("list", { name: "My actions" }).getByRole("link", { name: "Lock the investment case" }).click();
  await page.getByRole("button", { name: "Lock version 1" }).click();
  await expect(page.getByRole("heading", { name: "Investment case, version 1" })).toBeVisible();
  await expect(ebitda).toContainText("No approved figure for Supported adjusted EBITDA yet.");

  // 4. The approved figure breaks one assumption; the director marks another, with evidence.
  await page.goto(`${base}/documents`);
  await page.getByRole("listitem").filter({ hasText: "09-financial-due-diligence.docx" }).getByRole("link", { name: "Review 2 facts" }).click();
  // Its two facts were read on upload.
  const approveFact = page.getByRole("button", { name: "Approve", exact: true });
  await expect(approveFact).toHaveCount(2);
  await approveFact.first().click();
  await expect(approveFact).toHaveCount(1);
  await approveFact.click();
  await expect(approveFact).toHaveCount(0);
  await page.goto(caseTab);
  await expect(ebitda).toContainText("£136,000 below the assumption");
  await page.getByRole("button", { name: `Check ${FOUNDERS}` }).click();
  form = page.getByRole("form", { name: `Check ${FOUNDERS}` });
  await form.getByLabel("Does it still hold?").selectOption({ label: "Broken" });
  await form.getByRole("button", { name: "Save check" }).click();
  await expect(form.getByRole("alert")).toContainText("at least one approved record");
  await form.getByLabel(`Finding: ${finding}`).check();
  await form.getByRole("button", { name: "Save check" }).click();
  await expect(page.getByTestId("drift")).toHaveCount(2);
  await page.goto(`${base}/integration?tab=approval`);
  await expect(page.getByTestId("gate-8")).toContainText("waiting for the Portfolio Director's decision");
  await expect(page.getByTestId("gate-9")).toContainText("Portfolio Director approval");

  // 5. One is accepted. The other changes the case, which counts only once version 2 is locked.
  const decide = async (title: string, choice: string, reason: string) => {
    await page.getByRole("button", { name: `Decide on ${title}` }).click();
    const f = page.getByRole("form", { name: `Decide on ${title}` });
    await f.getByLabel("What to do").selectOption({ label: choice });
    await f.getByLabel("Reason").fill(reason);
    await f.getByRole("button", { name: "Record decision" }).click();
    await expect(page.getByTestId("drift").filter({ hasText: title })).toContainText(reason);
  };
  await page.goto(caseTab);
  await decide(FOUNDERS, "Accept it", "A six-month handover is agreed");
  await decide(EBITDA, "Change the case", "Diligence supports less profit");
  await expect(page.getByTestId("drift").filter({ hasText: EBITDA })).toContainText("Case change not locked yet");
  await page.getByRole("button", { name: `Set number for ${EBITDA}` }).click();
  form = page.getByRole("form", { name: `Set number for ${EBITDA}` });
  await form.getByLabel(/Your own wording/).fill("Supported EBITDA of £1,258,000 is sustainable");
  await form.getByLabel("Number assumed").fill("1,258,000");
  await form.getByRole("button", { name: "Save" }).click();
  await expect(page.getByTestId("case-changes")).toContainText("Supported EBITDA of £1,258,000 is sustainable");
  await page.getByLabel("Why the case is changing").fill("Price lowered to match supported profit");
  await page.getByRole("button", { name: "Lock version 2" }).click();
  await expect(page.getByRole("heading", { name: "Investment case, version 2" })).toBeVisible();
  await expect(page.getByTestId("case-item").filter({ hasText: "Supported EBITDA of £1,258,000" })).toContainText("Holding");
  await page.getByTestId("case-version-1").locator("summary").click();
  await expect(page.getByTestId("case-version-1")).toContainText(EBITDA);
  await expect(page.getByTestId("case-version-2")).toContainText("Price lowered to match supported profit");
  await page.goto(`${base}/integration?tab=approval`);
  await expect(page.getByTestId("gate-8")).not.toContainText("waiting for");
  await page.goto(`${base}/decisions`);
  await expect(page.getByText("A six-month handover is agreed")).toBeVisible();

  // 6. Forty days after completion the Day 30 review is open. The gap is worked out by code, and a source is required.
  const daysAgo = (n: number) => new Date(Date.now() - n * 86_400_000).toISOString().slice(0, 10);
  await page.goto(`${base}?view=summary`);
  await page.getByRole("combobox", { name: /milestone/i }).selectOption({ label: "Completed" });
  await page.locator("input[type=date]").last().fill(daysAgo(40));
  await page.getByRole("button", { name: "Record milestone" }).click();
  await expect(page.getByRole("list", { name: "Recorded milestones" })).toContainText("Completed");
  await expect(page.getByRole("list", { name: "Headline figures" })).toContainText("0Drift from the investment case to decide");
  await page.goto(`${base}?view=board`);
  await page.getByRole("link", { name: "Day 30 review of the investment case" }).click();
  await page.getByRole("button", { name: `Enter figure for ${KEEP}` }).click();
  form = page.getByRole("form", { name: `Enter figure for ${KEEP}` });
  await form.getByLabel("Figure (%)").fill("90");
  await form.getByLabel("Figure is from").fill(daysAgo(5));
  await form.getByRole("button", { name: "Save figure" }).click();
  await expect(form.getByRole("alert")).toContainText("Say where the figure comes from");
  await form.getByLabel("Where it comes from").fill("Management accounts");
  await form.getByRole("button", { name: "Save figure" }).click();
  await expect(page.getByTestId("target-review")).toContainText("90%, 2 percentage points below the target of at least 92%.");
  await expect(page.getByTestId("adds-up")).toContainText("Not calculable");
  await expect((await openStudio(page, base, 26)).getByRole("cell", { name: "Position now" })).toBeVisible();
  await signOut();

  // 7. The functional lead sees the one target they own and nothing else of the case.
  await signIn(page, LEAD);
  await page.goto(caseTab);
  await expect(page.getByRole("list", { name: "Your targets" })).toContainText("from 89% to at least 92%");
  await expect(page.getByRole("list", { name: "Your targets" })).toContainText("90%, 2 percentage points below");
  await expect(page.getByText("EBITDA")).toHaveCount(0);
  await page.goto(`${base}/decisions`);
  await expect(page.getByText("A six-month handover is agreed")).toHaveCount(0);
  // The deck opens straight on the slides: choosing a theme and rewording titles are for the deal's editors.
  await page.goto(`${base}/presentation?slide=26`);
  await expect(page.getByTestId("slide-26")).toBeVisible();
  await expect(page.getByTestId("slide-26").getByText("Position now")).toHaveCount(0);
  await expect(page.getByLabel("Title for slide 26")).toHaveCount(0);
  await expect(page.getByRole("link", { name: "Change theme" })).toHaveCount(0);
});
