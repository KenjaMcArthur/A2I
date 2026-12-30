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

/** Open the Presentation Studio on one slide. The first visit to a deal opens on the theme choice, so pick one there. */
export async function openStudio(page: Page, base: string, slide = 1) {
  await page.goto(`${base}/presentation?slide=${slide}`);
  const studio = page.getByRole("list", { name: "Outline" }); // the page's heading also shows while it is still loading
  const themes = page.getByRole("heading", { name: "Choose a theme" });
  await expect(studio.or(themes)).toBeVisible();
  if (await themes.isVisible()) {
    await page.getByRole("button", { name: "Use A2IK plum" }).click();
    await expect(studio).toBeVisible();
    if (slide !== 1) await page.goto(`${base}/presentation?slide=${slide}`);
  }
  await expect(page.getByTestId(`slide-${slide}`)).toBeVisible();
  return page.getByTestId(`slide-${slide}`);
}

/** The downloads sit in one menu. */
export const openExports = (page: Page) => page.locator("summary").filter({ hasText: "Export" }).click();

/** "/acquisitions/<id>" of the deal whose page is open. */
export const dealPath = (page: Page) => new URL(page.url()).pathname.split("/").slice(0, 3).join("/");
