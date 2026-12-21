import { expect, test } from "@playwright/test";

test("an Integration Manager creates Project Atlas, and an outsider cannot see it", async ({ page }) => {
  // 1. The A2IK interface opens on the portfolio, empty at first.
  await page.goto("/");
  await expect(page.getByRole("navigation", { name: "Main" })).toContainText("A2IK");
  await expect(page.getByRole("heading", { name: "Portfolio Overview" })).toBeVisible();
  await expect(page.getByText("No acquisitions yet")).toBeVisible();

  // 2. Validation runs on the server: a bad currency is refused with a clear message.
  await page.getByRole("link", { name: "New acquisition" }).click();
  await page.getByLabel("Code name").fill("Project Atlas");
  await page.getByLabel("Sector").fill("HR & Payroll Software");
  await page.getByLabel("Reporting currency").fill("pounds");
  await page.getByRole("button", { name: "Create acquisition" }).click();
  await expect(page.getByText("Use a three-letter currency code, e.g. GBP")).toBeVisible();

  // 3. With valid input, the workspace is created at the LOI stage.
  await page.getByLabel("Reporting currency").fill("GBP");
  await page.getByRole("button", { name: "Create acquisition" }).click();
  await expect(page.getByRole("heading", { name: "Acquisition Overview" })).toBeVisible();
  await expect(page.getByText("Project Atlas").first()).toBeVisible();
  await expect(page.getByText("Your role: Integration Manager")).toBeVisible();
  const timeline = page.getByRole("list", { name: "Deal lifecycle" });
  await expect(timeline).toContainText("Letter of intent");
  const atlasUrl = page.url();

  // 4. Workspace navigation appears, with planned sections clearly marked.
  await page.getByRole("link", { name: "Business Analysis" }).click();
  await expect(page.getByText("Planned for milestone 3")).toBeVisible();

  // 5. Ask A2IK opens and closes as a side panel.
  await page.getByRole("button", { name: /Ask A2IK/ }).click();
  await expect(page.getByRole("complementary", { name: "Ask A2IK" })).toBeVisible();
  await page.getByRole("button", { name: "Close Ask A2IK" }).click();
  await expect(page.getByRole("complementary", { name: "Ask A2IK" })).toBeHidden();

  // 6. A user who is not a member sees neither the deal in the list nor the page itself.
  await page.goto("/settings");
  await page.getByLabel("Act as").selectOption({ label: "Jordan Lee (outsider@northbridge.example)" });
  await page.getByRole("button", { name: "Switch user" }).click();
  await expect(page.getByText("No acquisitions yet")).toBeVisible();
  await page.goto(atlasUrl);
  await expect(page.getByText("This page doesn't exist, or you don't have access to it.")).toBeVisible();
});
