import path from "node:path";
import { expect, test, type Page } from "@playwright/test";
import { signIn } from "./helpers";

const DOCS = path.join(process.cwd(), "test-data/project-brij/synthetic-documents");
const HR = "hr.lead@northbridge.example";
const DIRECTOR = "portfolio.director@northbridge.example";
const LEAD = "functional.lead@northbridge.example";

test("People: HR lead finds the CTO gap, the director approves retention, and a functional lead sees nothing", async ({ page }) => {
  test.setTimeout(180_000);
  const signOut = async () => {
    await page.goto("/settings");
    await page.getByRole("button", { name: "Sign out" }).click();
    await expect(page.getByRole("heading", { name: "Sign in" })).toBeVisible();
  };
  const menu = page.getByRole("navigation", { name: "Main" });
  const add = async (p: Page, person: string, role: string) => {
    await p.getByLabel("Person", { exact: true }).selectOption({ label: person });
    await p.getByLabel("Role", { exact: true }).selectOption({ label: role });
    await p.getByRole("button", { name: "Add to team" }).click();
    await expect(p.getByText(new RegExp(`^Added .* as ${role}\\.$`))).toBeVisible();
  };

  // 1. The Integration Manager uploads two documents, marks them for HR and builds the team.
  await signIn(page);
  await page.goto("/acquisitions/new");
  await page.getByLabel("Code name").fill("Project People");
  await page.getByLabel("Sector").fill("Retail Software");
  await page.getByRole("button", { name: "Create acquisition" }).click();
  await expect(page.getByRole("heading", { name: "Documents", exact: true })).toBeVisible();
  const base = page.url().replace(/\/documents$/, "");
  for (const [title, file] of [["Organisation chart", "13-organisation-chart.docx"], ["Management interviews", "14-management-interviews.docx"]]) {
    await page.getByLabel("Document title").fill(title);
    await page.getByLabel(/PDF, Word or Excel file/).setInputFiles(path.join(DOCS, file));
    await page.getByRole("button", { name: "Upload" }).click();
    await expect(page.getByText(`Uploaded "${title}".`)).toBeVisible();
    await page.getByLabel(`Who can see ${title}`).selectOption("PEOPLE");
    await expect(page.getByLabel(`Who can see ${title}`)).toHaveValue("PEOPLE");
    // Reloading before the save finishes would show the old setting.
    await expect(page.getByRole("status").filter({ hasText: "Saved." })).toBeVisible();
    await page.reload();
    await expect(page.getByLabel(`Who can see ${title}`)).toHaveValue("PEOPLE");
  }
  await page.goto(`${base}/team`);
  await add(page, `Nadia Clarke (${HR})`, "HR lead");
  await add(page, `Sam Patel (${DIRECTOR})`, "Portfolio Director");
  await add(page, `Ben Okafor (${LEAD})`, "Functional lead");
  await page.goto(`${base}/people`);
  await expect(page.getByText("The HR lead makes changes on this page.")).toBeVisible();
  await signOut();

  // 2. The HR lead reads both documents and approves the two leaders.
  await signIn(page, HR);
  await page.goto(base);
  await menu.getByRole("link", { name: "People" }).click();
  for (const [title, result] of [["Organisation chart", /3 new roles proposed/], ["Management interviews", /2 waiting roles added to/]] as const) {
    await page.getByLabel("Document to read").selectOption({ label: title });
    await page.getByRole("button", { name: "Propose key roles" }).click();
    await expect(page.getByText(result)).toBeVisible();
  }
  const cto = page.getByTestId("key-role").filter({ hasText: "Chief Technology Officer" });
  await expect(cto).toContainText("Critical gap");
  await expect(cto).toContainText("Nobody is named to stand in.");
  await expect(cto).toContainText("Leaves after completion: After 9 months");
  await expect(cto).toContainText("Handover needs: 6 months");
  for (const role of ["Chief Technology Officer", "Chief Executive Officer"]) {
    await page.getByRole("button", { name: `Approve ${role}` }).click();
    await expect(page.getByRole("button", { name: `Approve ${role}` })).toHaveCount(0);
  }

  // 3. One total for two roles goes to the Portfolio Director; one role alone is refused and nothing typed is lost.
  await page.getByRole("link", { name: "Retention", exact: true }).click();
  const offer = page.getByRole("form", { name: "Propose a retention offer" });
  await offer.getByLabel("Name of the offer").fill("Leadership offer");
  await offer.getByLabel(/What is offered/).fill("Paid twelve months after completion");
  await offer.getByLabel(/Total cost/).fill("60,000");
  await offer.getByLabel("Chief Technology Officer").check();
  await offer.getByRole("button", { name: /Propose/ }).click();
  await expect(offer.getByRole("alert")).toContainText("Choose at least two roles.");
  await offer.getByLabel("Chief Executive Officer").check();
  await expect(offer.getByLabel("Name of the offer")).toHaveValue("Leadership offer");
  await offer.getByRole("button", { name: /Propose/ }).click();
  await expect(page.getByTestId("retention-offer")).toContainText("£60,000");

  // 4. Employment checks: record one answer.
  await page.getByRole("link", { name: "Employment checks", exact: true }).click();
  await page.getByRole("button", { name: "Start the employment checks" }).click();
  const check = page.getByTestId("check-EMP-01");
  await check.getByRole("button", { name: "Record the answer" }).click();
  await check.getByLabel("What the specialist said").fill("This is a share sale, so TUPE does not apply to it.");
  await check.getByLabel("Specialist or firm").fill("Fictional Law LLP");
  await check.getByLabel("Date of the answer").fill("2026-12-10");
  await check.getByRole("button", { name: "Record answer" }).click();
  await expect(check).toContainText("Answered");
  await expect(page.getByRole("list", { name: "People summary" })).toContainText("1 of 6");
  await signOut();

  // 5. The Portfolio Director finds the offer in My actions and approves it.
  await signIn(page, DIRECTOR);
  await page.getByRole("list", { name: "My actions" }).getByRole("link", { name: /1 retention offer waits/ }).click();
  await page.getByRole("button", { name: "Approve offer" }).click();
  await expect(page.getByTestId("retention-offer")).toContainText("Approved");
  await signOut();

  // 6. The Integration Manager updates the plan.
  await signIn(page);
  await page.goto(`${base}/integration`);
  await page.getByRole("button", { name: /Generate|Regenerate|Update/ }).first().click();
  await expect(page.getByText("Chief Technology Officer and stand-in work side by side for 6 months").first()).toBeVisible();
  await signOut();

  // 7. A functional lead has no menu link, no page, and nothing on the board.
  await signIn(page, LEAD);
  await page.goto(`${base}?view=board`);
  await expect(menu.getByRole("link", { name: "Team" })).toBeVisible();
  await page.waitForLoadState("networkidle");
  await expect(menu.getByRole("link", { name: "People" })).toHaveCount(0);
  await expect(page.getByText("Employment checks")).toHaveCount(0);
  await page.goto(`${base}/people`);
  await expect(page.getByTestId("key-role")).toHaveCount(0);
  await expect(page.getByRole("heading", { name: /not found/i })).toBeVisible();
});
