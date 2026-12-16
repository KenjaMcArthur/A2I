import { expect, type Page } from "@playwright/test";

export const DEMO_PASSWORD = process.env.A2IK_DEMO_PASSWORD || "atlas-demo-2026";
export const ALEX = "integration.manager@northbridge.example";

/** Sign in through the real sign-in page. */
export async function signIn(page: Page, email = ALEX, password = DEMO_PASSWORD) {
  await page.goto("/sign-in");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(password);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByRole("heading", { name: "Portfolio Overview" })).toBeVisible();
}
