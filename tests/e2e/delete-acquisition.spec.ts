import { signIn } from "./helpers";
import { expect, test } from "@playwright/test";

test("an acquisition can be deleted from the Portfolio Overview after typing its code name", async ({ page }) => {
  await signIn(page);
  await page.goto("/acquisitions/new");
  await page.getByLabel("Code name").fill("Project Atlas Delete");
  await page.getByLabel("Sector").fill("HR & Payroll Software");
  await page.getByRole("button", { name: "Create acquisition" }).click();
  await expect(page.getByText("Project Atlas Delete").first()).toBeVisible();

  await page.goto("/");
  await page.getByRole("link", { name: "Delete Project Atlas Delete" }).click();
  await expect(page.getByRole("heading", { name: "Delete Project Atlas Delete?" })).toBeVisible();
  await expect(page.getByRole("list", { name: "What will be deleted" })).toContainText("0 documents and their stored files");

  // The button stays disabled until the code name is typed exactly.
  const button = page.getByRole("button", { name: "Delete permanently" });
  await expect(button).toBeDisabled();
  await page.getByLabel(/To confirm, type the code name/).fill("Project Atlas");
  await expect(button).toBeDisabled();
  await page.getByLabel(/To confirm, type the code name/).fill("Project Atlas Delete");
  await button.click();

  await expect(page.getByRole("heading", { name: "Portfolio Overview" })).toBeVisible();
  await expect(page.getByText("The acquisition was deleted.")).toBeVisible();
  await expect(page.getByRole("list", { name: "Acquisitions" }).getByText("Project Atlas Delete")).toHaveCount(0);
});
