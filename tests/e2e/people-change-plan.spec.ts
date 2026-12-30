import { expect, test } from "@playwright/test";
import { signIn } from "./helpers";

const HR = "hr.lead@northbridge.example";
const DIRECTOR = "portfolio.director@northbridge.example";
const LEADERS = "acquired.leadership@northbridge.example";

test("Change plan: a message needs HR and the director, busy teams are flagged, and acquired leaders read what is shared", async ({ page }) => {
  test.setTimeout(180_000);
  const signOut = async () => {
    await page.goto("/settings");
    await page.getByRole("button", { name: "Sign out" }).click();
    await expect(page.getByRole("heading", { name: "Sign in" })).toBeVisible();
  };

  // 1. The Integration Manager builds the team and records that the deal completed 40 days ago.
  await signIn(page);
  await page.goto("/acquisitions/new");
  await page.getByLabel("Code name").fill("Project Change");
  await page.getByLabel("Sector").fill("Retail Software");
  await page.getByRole("button", { name: "Create acquisition" }).click();
  await expect(page.getByRole("heading", { name: "Documents", exact: true })).toBeVisible();
  const base = page.url().replace(/\/documents$/, "");
  await page.goto(`${base}/team`);
  for (const [person, role] of [[`Nadia Clarke (${HR})`, "HR lead"], [`Sam Patel (${DIRECTOR})`, "Portfolio Director"], [`Rachel Hughes (${LEADERS})`, "Acquired leadership"]]) {
    await page.getByLabel("Person", { exact: true }).selectOption({ label: person });
    await page.getByLabel("Role", { exact: true }).selectOption({ label: role });
    await page.getByRole("button", { name: "Add to team" }).click();
    await expect(page.getByText(new RegExp(`^Added .* as ${role}\\.$`))).toBeVisible();
  }
  await page.goto(`${base}?view=summary`);
  await page.getByLabel("Milestone").selectOption({ label: "Completed" });
  await page.getByLabel("Date it happened").fill(new Date(Date.now() - 40 * 86_400_000).toISOString().slice(0, 10));
  await page.getByRole("button", { name: "Record milestone" }).click();
  await expect(page.getByRole("list", { name: "Recorded milestones" })).toContainText("Completed");

  // 2. Two messages in the wrong order, and two changes for one team in the same month.
  await page.goto(`${base}/people?tab=messages`);
  const draft = page.getByRole("form", { name: "Draft a message" });
  for (const [who, day, title] of [["Employees of the acquired company", "0", "Welcome to the group"], ["Customers", "-2", "News for customers"]]) {
    await draft.getByLabel("Who it is for").selectOption({ label: who });
    await draft.getByLabel(/Who delivers it/).fill("Chief Executive Officer");
    await draft.getByLabel(/Days from completion/).fill(day);
    await draft.getByLabel("Title").fill(title);
    await draft.getByLabel("Message", { exact: true }).fill("Your day to day work stays the same.");
    await draft.getByRole("button", { name: "Save draft" }).click();
    await expect(page.getByTestId("message").filter({ hasText: title })).toBeVisible();
  }
  const welcome = page.getByTestId("message").filter({ hasText: "Welcome to the group" });
  await expect(page.getByTestId("message").filter({ hasText: "News for customers" })).toContainText("Customers would hear before employees.");
  await page.getByRole("link", { name: "Changes", exact: true }).click();
  const change = page.getByRole("form", { name: "Add a change" });
  for (const title of ["New support tool", "New support hours"]) {
    await change.getByLabel("What changes").fill(title);
    await change.getByLabel(/Starts, in days/).fill("0");
    await change.getByLabel("Customer success and support").check();
    if (title === "New support hours") await change.getByLabel(/alters the integration mandate/).check();
    await change.getByRole("button", { name: "Add change" }).click();
    await expect(page.getByTestId("change").filter({ hasText: title })).toBeVisible();
  }
  await expect(page.getByTestId("busy-teams")).toContainText("Customer success and support: 2 changes in");
  await signOut();

  // 3. HR checks the welcome message, rates a change and records the Day 30 totals.
  await signIn(page, HR);
  await page.getByRole("list", { name: "My actions" }).getByRole("link", { name: /2 messages wait for your check/ }).click();
  await expect(welcome.getByRole("button", { name: /^Approve/ })).toHaveCount(0);
  await welcome.getByRole("button", { name: /HR check/ }).click();
  await welcome.getByRole("button", { name: "Checked, ready for approval" }).click();
  await expect(welcome).toContainText("Checked by HR");
  await page.getByRole("link", { name: "Changes", exact: true }).click();
  const hours = page.getByTestId("change").filter({ hasText: "New support hours" });
  await hours.getByRole("button", { name: /^Rate/ }).click();
  await hours.getByLabel(/How hard/).selectOption("HIGH");
  await hours.getByLabel("What support they get").fill("Four weeks' notice and a named contact");
  await hours.getByRole("button", { name: "Save rating" }).click();
  await expect(hours).toContainText("High effect");
  await page.getByRole("link", { name: "Staff check-ins", exact: true }).click();
  const checkIn = page.getByRole("form", { name: "Record the Day 30 check-in" });
  await checkIn.getByLabel(/How many people answered/).fill("40");
  for (const [part, n] of [["agree", "30"], ["neutral", "6"], ["disagree", "3"]]) for (const box of await checkIn.getByLabel(new RegExp(`\\. ${part}$`)).all()) await box.fill(n);
  await checkIn.getByRole("button", { name: /Save Day 30/ }).click();
  await expect(checkIn.getByRole("alert")).toContainText("add up to 39, not 40");
  for (const box of await checkIn.getByLabel(/\. disagree$/).all()) await box.fill("4");
  await checkIn.getByRole("button", { name: /Save Day 30/ }).click();
  await expect(page.getByRole("table", { name: "Share of people who agree" })).toContainText("75%");
  await signOut();

  // 4. The Portfolio Director approves both, shares the message, and finds it on slide 15.
  await signIn(page, DIRECTOR);
  await page.goto(`${base}/people?tab=changes`);
  await page.getByRole("button", { name: "Approve New support hours" }).click();
  await expect(hours).toContainText("Mandate change approved");
  await page.goto(`${base}/people?tab=messages`);
  await page.getByRole("button", { name: "Approve Welcome to the group" }).click();
  await expect(welcome).toContainText("Approved");
  await page.getByRole("button", { name: "Share Welcome to the group" }).click();
  await expect(welcome).toContainText("Shared with acquired leadership");
  await page.goto(`${base}/presentation`);
  await expect(page.getByText("Welcome to the group").first()).toBeVisible();
  await expect(page.getByText("News for customers")).toHaveCount(0);
  await signOut();

  // 5. Once released, acquired leadership sees the shared message and nothing else from the page.
  await signIn(page);
  await page.goto(`${base}/team`);
  await page.getByRole("button", { name: "Release access for Rachel Hughes" }).click();
  await expect(page.getByText("Access released for Rachel Hughes.")).toBeVisible();
  await signOut();
  await signIn(page, LEADERS);
  await page.goto(base);
  await page.getByRole("navigation", { name: "Main" }).getByRole("link", { name: "People" }).click();
  await expect(page.getByRole("heading", { name: "Messages to deliver" })).toBeVisible();
  await expect(page.getByTestId("shared-message")).toHaveCount(1);
  await expect(page.getByTestId("shared-message")).toContainText("Welcome to the group");
  await page.goto(`${base}/people?tab=changes`);
  await expect(page.getByText("New support hours")).toHaveCount(0);
});
