import { expect, test } from "@playwright/test";
import { signIn } from "./helpers";

const DIRECTOR = "portfolio.director@northbridge.example";

test("deal board: move a card, filter, and a Portfolio Director opens on the summary", async ({ page }) => {
  test.setTimeout(120_000);
  const signOut = async () => {
    await page.goto("/settings");
    await page.getByRole("button", { name: "Sign out" }).click();
    await expect(page.getByRole("heading", { name: "Sign in" })).toBeVisible();
  };
  await signIn(page);
  await page.goto("/acquisitions/new");
  await page.getByLabel("Code name").fill("Project Board");
  await page.getByLabel("Sector").fill("HR & Payroll Software");
  await page.getByRole("button", { name: "Create acquisition" }).click();
  await expect(page.getByRole("heading", { name: "Documents", exact: true })).toBeVisible();
  const base = page.url().replace(/\/documents$/, "");

  // 1. A new deal's board is empty and says where to start.
  await page.goto(base);
  await expect(page.getByText("Nothing on the board yet")).toBeVisible();

  // 2. Add an activity; it appears as a row with the status To do.
  await page.goto(`${base}/integration`);
  const add = page.locator("section").filter({ has: page.getByRole("heading", { name: "Add your own activity" }) });
  await add.getByRole("button", { name: "Add an activity" }).click();
  await add.getByLabel(/Title/).fill("Agree payroll cover");
  await add.getByLabel("Workstream").selectOption("WS04");
  await add.getByLabel(/Start day/).fill("0");
  await add.getByLabel(/Duration/).fill("5");
  await add.getByLabel(/Owner/).fill("HR lead");
  await add.getByLabel("Success criteria").fill("Rota signed by the payroll team");
  await add.getByRole("button", { name: "Add activity" }).click();
  await expect(page.getByTestId("activity-A-001")).toContainText("Agree payroll cover");
  await page.goto(base);
  const row = page.getByRole("row").filter({ hasText: "Agree payroll cover" });
  const status = (name: string) => row.getByRole("cell", { name, exact: true });
  await expect(page.getByRole("region", { name: "Days 1 to 30", exact: true })).toContainText("Agree payroll cover");
  await expect(status("To do")).toBeVisible();

  // 3. Blocked needs a reason; with one, the row says Blocked.
  await row.getByLabel("Move Agree payroll cover").click();
  await row.getByLabel("Move to").selectOption("BLOCKED");
  await row.getByRole("button", { name: "Save" }).click();
  await expect(row.getByRole("alert")).toHaveText("Say what is blocking this activity.");
  await row.getByLabel("Move to").selectOption("BLOCKED");
  await row.getByLabel(/Note/).fill("Waiting for the bank");
  await row.getByRole("button", { name: "Save" }).click();
  await expect(row).toContainText("Blocked: Waiting for the bank");
  await expect(status("Blocked")).toBeVisible();
  await expect(page.getByRole("list", { name: "Work by status" })).toHaveText("Blocked 1");

  // 4. Filters live in the page address.
  await page.getByLabel("Owner").selectOption("HR lead");
  await page.getByLabel("Type of work").selectOption({ label: "Due diligence" });
  await page.getByRole("button", { name: "Filter" }).click();
  await expect(page).toHaveURL(/owner=HR\+lead/);
  await expect(page.getByText("Nothing matches these filters.")).toBeVisible();
  await page.getByRole("link", { name: "Clear" }).click();
  await expect(status("Blocked")).toBeVisible();

  // 5. The Portfolio Director joins, and opens on the summary without clicking anything.
  await page.goto(`${base}/team`);
  await page.getByLabel("Person", { exact: true }).selectOption({ label: `Sam Patel (${DIRECTOR})` });
  await page.getByLabel("Role", { exact: true }).selectOption({ label: "Portfolio Director" });
  await page.getByRole("button", { name: "Add to team" }).click();
  await expect(page.getByText(/^Added .* as Portfolio Director\.$/)).toBeVisible();
  await signOut();
  await signIn(page, DIRECTOR);
  await page.goto(base);
  await expect(page.getByRole("heading", { name: "Project Board has no completion date yet, with 1 piece of work overdue or blocked" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Needs your decision" })).toBeVisible();
  await expect(page.getByRole("list", { name: "Headline figures" })).toContainText("0 of 1");
  await expect(page.getByRole("list", { name: "Needs attention" })).toContainText("Agree payroll cover");
  await page.getByRole("row", { name: /HR/ }).getByRole("link").click();
  await expect(status("Blocked")).toBeVisible();

  // 6. The Integration Manager assigns the activity to Ben, who sees it in My actions and finishes it himself.
  await signOut();
  await signIn(page);
  await page.goto(`${base}/team`);
  await page.getByLabel("Person", { exact: true }).selectOption({ label: "Ben Okafor (functional.lead@northbridge.example)" });
  await page.getByLabel("Role", { exact: true }).selectOption({ label: "Functional lead" });
  await page.getByRole("button", { name: "Add to team" }).click();
  await expect(page.getByText("Added Ben Okafor as Functional lead.")).toBeVisible();
  await page.goto(base);
  await row.getByLabel("Assign Agree payroll cover").click();
  await row.getByLabel("Person responsible").selectOption({ label: "Ben Okafor" });
  await row.getByRole("button", { name: "Save owner" }).click();
  await expect(row).toContainText("Ben Okafor, HR lead");

  await signOut();
  await signIn(page, "functional.lead@northbridge.example");
  await page.getByRole("list", { name: "My actions" }).getByRole("link", { name: /Finish 1 piece of work assigned to you/ }).click();
  await expect(page.getByLabel("Only mine")).toBeChecked();
  await expect(page.getByLabel("Assign Agree payroll cover")).toHaveCount(0);
  await row.getByLabel("Move Agree payroll cover").click();
  await row.getByLabel("Move to").selectOption("DONE");
  await row.getByRole("button", { name: "Save" }).click();
  await expect(row).toBeHidden(); // finished work is folded away
  await page.getByText("Show finished work").click();
  await expect(status("Done")).toBeVisible();
});
