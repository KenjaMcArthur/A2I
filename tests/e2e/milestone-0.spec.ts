import { expect, test } from "@playwright/test";
import { DEMO_PASSWORD, signIn } from "./helpers";

test("sign in, create Project Atlas, and an outsider cannot see it", async ({ page }) => {
  // 1. Signed-out visitors are sent to sign in; a wrong password is refused with a neutral message.
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Sign in" })).toBeVisible();
  await page.getByLabel("Email").fill("integration.manager@northbridge.example");
  await page.getByLabel("Password").fill("not the password");
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByText("Email or password is incorrect.")).toBeVisible();
  await page.getByLabel("Password").fill(DEMO_PASSWORD);
  await page.getByRole("button", { name: "Sign in" }).click();

  // The A2IK interface opens on the portfolio, empty at first.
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
  // The next step for a new acquisition is uploading its documents, so it opens on the Documents page.
  await expect(page.getByRole("heading", { name: "Documents", exact: true })).toBeVisible();
  await expect(page.getByText(/No documents yet\. Upload everything you have/)).toBeVisible();
  await page.getByRole("link", { name: "Acquisition Overview" }).click();
  await page.getByRole("navigation", { name: "Overview sections" }).getByRole("link", { name: "Summary" }).click();
  await expect(page.getByText("Project Atlas").first()).toBeVisible();
  await expect(page.getByText("Your role: Integration Manager")).toBeVisible();
  const timeline = page.getByRole("list", { name: "Deal lifecycle" });
  await expect(timeline).toContainText("Letter of intent");
  const atlasUrl = page.url();

  // 4. Workspace navigation works (every section is built from milestone 5).
  await page.getByRole("link", { name: "Value Creation" }).click();
  await expect(page.getByRole("heading", { name: "Value Creation", level: 1 })).toBeVisible();

  // 5. Ask A2IK opens and closes as a side panel.
  await page.getByRole("button", { name: /Ask A2IK/ }).click();
  await expect(page.getByRole("complementary", { name: "Ask A2IK" })).toBeVisible();
  await page.getByRole("button", { name: "Close Ask A2IK" }).click();
  await expect(page.getByRole("complementary", { name: "Ask A2IK" })).toBeHidden();

  // 6. A user who is not a member sees neither the deal in the list nor the page itself.
  await page.goto("/settings");
  await page.getByRole("button", { name: "Sign out" }).click();
  await expect(page.getByRole("heading", { name: "Sign in" })).toBeVisible();
  await page.goto(atlasUrl); // signed out: back to sign-in
  await expect(page.getByRole("heading", { name: "Sign in" })).toBeVisible();
  await signIn(page, "outsider@northbridge.example");
  await expect(page.getByText("No acquisitions yet")).toBeVisible();
  await page.goto(atlasUrl);
  await expect(page.getByText("This page doesn't exist, or you don't have access to it.")).toBeVisible();
});
