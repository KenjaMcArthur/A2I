import path from "node:path";
import { signIn } from "./helpers";
import { expect, test, type Page } from "@playwright/test";

const IM = path.join(process.cwd(), "test-data/project-atlas/synthetic-documents/02-information-memorandum.pdf");
const LEAD = "functional.lead@northbridge.example";
const TARGET = "acquired.leadership@northbridge.example";

async function signOut(page: Page) {
  await page.goto("/settings");
  await page.getByRole("button", { name: "Sign out" }).click();
  await expect(page.getByRole("heading", { name: "Sign in" })).toBeVisible();
}

test("team, stage permissions, decision register and history", async ({ page }) => {
  test.setTimeout(120_000);
  await signIn(page);
  await page.goto("/acquisitions/new");
  await page.getByLabel("Code name").fill("Project Atlas Team");
  await page.getByLabel("Sector").fill("HR & Payroll Software");
  await page.getByRole("button", { name: "Create acquisition" }).click();
  await expect(page.getByRole("heading", { name: "Documents", exact: true })).toBeVisible();
  const base = page.url().replace(/\/documents$/, "");

  // 1. Upload the IM: it starts as Controlled.
  await page.getByLabel(/PDF, Word or Excel files/).setInputFiles(IM);
  await page.getByRole("button", { name: "Upload" }).click();
  await expect(page.getByText(/Uploaded "02-information-memorandum"/)).toBeVisible();
  await expect(page.getByLabel("Who can see 02-information-memorandum")).toHaveValue("CONTROLLED");

  // 2. Team: add a functional lead and someone from the acquired company's leadership.
  await page.getByRole("link", { name: "Team" }).click();
  await page.getByLabel("Person", { exact: true }).selectOption({ label: "Ben Okafor (functional.lead@northbridge.example)" });
  await page.getByLabel("Role", { exact: true }).selectOption({ label: "Functional lead" });
  await page.getByRole("button", { name: "Add to team" }).click();
  await expect(page.getByText("Added Ben Okafor as Functional lead.")).toBeVisible();
  await page.getByLabel("Person", { exact: true }).selectOption({ label: "Rachel Hughes (acquired.leadership@northbridge.example)" });
  await page.getByLabel("Role", { exact: true }).selectOption({ label: "Acquired leadership" });
  await page.getByRole("button", { name: "Add to team" }).click();
  const rachel = page.getByTestId("member").filter({ hasText: "Rachel Hughes" });
  await expect(rachel).toContainText("No access until completion and release");
  await expect(rachel.getByRole("button", { name: "Release access for Rachel Hughes" })).toHaveCount(0);

  // 3. Before the SPA the lead sees no controlled document; acquired leadership can't see the deal at all.
  await signOut(page);
  await signIn(page, LEAD);
  await page.getByRole("link", { name: "Project Atlas Team" }).click();
  await page.getByRole("link", { name: "Documents", exact: true }).click();
  await expect(page.getByText("No documents yet.")).toBeVisible();
  await signOut(page);
  await signIn(page, TARGET);
  await expect(page.getByText("No acquisitions yet")).toBeVisible();
  await page.goto(base);
  await expect(page.getByText("This page doesn't exist, or you don't have access to it.")).toBeVisible();

  // 4. The Integration Manager shares the IM; now the lead sees it.
  await signOut(page);
  await signIn(page);
  await page.goto(`${base}/documents`);
  await page.getByLabel("Who can see 02-information-memorandum").selectOption("SHARED");
  await expect(page.getByRole("status").filter({ hasText: "Saved." })).toBeVisible();
  await signOut(page);
  await signIn(page, LEAD);
  await page.goto(`${base}/documents`);
  await expect(page.getByText("02-information-memorandum.pdf")).toBeVisible();

  // 5. After completion the Integration Manager releases access; then acquired leadership can open the deal.
  await signOut(page);
  await signIn(page);
  await page.goto(`${base}?view=summary`);
  await page.getByLabel("Milestone").selectOption({ label: "Completed" });
  await page.getByLabel("Date it happened").fill("2027-03-01");
  await page.getByRole("button", { name: "Record milestone" }).click();
  await expect(page.getByRole("list", { name: "Recorded milestones" })).toContainText("Completed");
  await page.goto(`${base}/team`);
  await page.getByRole("button", { name: "Release access for Rachel Hughes" }).click();
  await expect(page.getByText("Access released for Rachel Hughes.")).toBeVisible();

  // 6. The decision register lists the permission changes and downloads as CSV; a fact has a history.
  await page.getByRole("link", { name: "Decision register" }).click();
  const decisions = page.getByRole("list", { name: "Decisions" });
  await expect(decisions).toContainText("Member access released");
  await expect(decisions).toContainText("Document confidentiality changed");
  await page.getByLabel("Kind").selectOption("Permission");
  await page.getByRole("button", { name: "Filter" }).click();
  await expect(decisions.getByRole("listitem")).toHaveCount(4);
  const download = page.waitForEvent("download");
  await page.getByRole("link", { name: "Download CSV" }).click();
  expect((await download).suggestedFilename()).toBe("decision-register.csv");

  await page.goto(`${base}/documents`);
  await page.getByRole("listitem").filter({ hasText: "02-information-memorandum.pdf" }).getByRole("link", { name: /^Review \d+ facts?$/ }).click();
  const revenue = page.getByTestId("fact-revenue").first();
  await revenue.getByRole("button", { name: "Approve", exact: true }).click();
  await expect(revenue).toContainText("Approved by");
  await revenue.getByRole("link", { name: "Comments and history" }).click();
  await expect(page.getByRole("list", { name: "History" })).toContainText("Fact proposed by extraction");
  await expect(page.getByRole("list", { name: "History" })).toContainText("Fact approved");

  await signOut(page);
  await signIn(page, TARGET);
  await page.getByRole("link", { name: "Project Atlas Team" }).click();
  await expect(page.getByText("Your role: Acquired leadership")).toBeVisible();
});
