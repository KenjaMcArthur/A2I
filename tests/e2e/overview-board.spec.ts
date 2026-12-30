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

  // 2. Add an activity; it lands in To do.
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
  const column = (name: string) => page.getByRole("region", { name, exact: true });
  await expect(column("To do")).toContainText("Agree payroll cover");

  // 3. Blocked needs a reason; with one, the card moves to In progress.
  await column("To do").getByLabel("Move Agree payroll cover").click();
  await column("To do").getByLabel("Move to").selectOption("BLOCKED");
  await column("To do").getByRole("button", { name: "Save" }).click();
  await expect(column("To do").getByRole("alert")).toHaveText("Say what is blocking this activity.");
  await column("To do").getByLabel("Move to").selectOption("BLOCKED");
  await column("To do").getByLabel(/Note/).fill("Waiting for the bank");
  await column("To do").getByRole("button", { name: "Save" }).click();
  await expect(column("In progress")).toContainText("Blocked: Waiting for the bank");
  await expect(column("To do")).toContainText("Nothing here.");

  // 4. Filters live in the page address.
  await page.getByLabel("Owner").selectOption("HR lead");
  await page.getByLabel("Type of work").selectOption({ label: "Due diligence" });
  await page.getByRole("button", { name: "Filter" }).click();
  await expect(page).toHaveURL(/owner=HR\+lead/);
  await expect(column("In progress")).toContainText("Nothing here.");
  await page.getByRole("link", { name: "Clear" }).click();
  await expect(column("In progress")).toContainText("Agree payroll cover");

  // 5. The Portfolio Director joins, and opens on the summary without clicking anything.
  await page.goto(`${base}/team`);
  await page.getByLabel("Person", { exact: true }).selectOption({ label: `Sam Patel (${DIRECTOR})` });
  await page.getByLabel("Role", { exact: true }).selectOption({ label: "Portfolio Director" });
  await page.getByRole("button", { name: "Add to team" }).click();
  await expect(page.getByText(/^Added .* as Portfolio Director\.$/)).toBeVisible();
  await signOut();
  await signIn(page, DIRECTOR);
  await page.goto(base);
  await expect(page.getByRole("heading", { name: "Needs your decision" })).toBeVisible();
  await expect(page.getByRole("list", { name: "Headline figures" })).toContainText("0 of 1");
  await expect(page.getByRole("list", { name: "Needs attention" })).toContainText("Agree payroll cover");
  await page.getByRole("row", { name: /HR/ }).getByRole("link").click();
  await expect(column("In progress")).toContainText("Agree payroll cover");

  // 6. The Integration Manager assigns the activity to Ben, who sees it in My actions and finishes it himself.
  await signOut();
  await signIn(page);
  await page.goto(`${base}/team`);
  await page.getByLabel("Person", { exact: true }).selectOption({ label: "Ben Okafor (functional.lead@northbridge.example)" });
  await page.getByLabel("Role", { exact: true }).selectOption({ label: "Functional lead" });
  await page.getByRole("button", { name: "Add to team" }).click();
  await expect(page.getByText("Added Ben Okafor as Functional lead.")).toBeVisible();
  await page.goto(base);
  await column("In progress").getByLabel("Assign Agree payroll cover").click();
  await column("In progress").getByLabel("Person responsible").selectOption({ label: "Ben Okafor" });
  await column("In progress").getByRole("button", { name: "Save owner" }).click();
  await expect(column("In progress")).toContainText("Ben Okafor, HR lead");

  await signOut();
  await signIn(page, "functional.lead@northbridge.example");
  await page.getByRole("list", { name: "My actions" }).getByRole("link", { name: /Finish 1 piece of work assigned to you/ }).click();
  await expect(page.getByLabel("Only mine")).toBeChecked();
  await expect(page.getByLabel("Assign Agree payroll cover")).toHaveCount(0);
  await column("In progress").getByLabel("Move Agree payroll cover").click();
  await column("In progress").getByLabel("Move to").selectOption("DONE");
  await column("In progress").getByRole("button", { name: "Save" }).click();
  await expect(column("Done")).toContainText("Agree payroll cover");
});
