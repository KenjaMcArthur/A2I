import path from "node:path";
import { signIn } from "./helpers";
import { expect, test, type Page } from "@playwright/test";

const IM = path.join(process.cwd(), "test-data/project-atlas/synthetic-documents/02-information-memorandum.pdf");
const LEAD = "functional.lead@northbridge.example";

async function signOut(page: Page) {
  await page.goto("/settings");
  await page.getByRole("button", { name: "Sign out" }).click();
  await expect(page.getByRole("heading", { name: "Sign in" })).toBeVisible();
}

test("comments with mentions, review requests, notifications and My actions", async ({ page }) => {
  test.setTimeout(120_000);
  await signIn(page);
  await page.goto("/acquisitions/new");
  await page.getByLabel("Code name").fill("Project Atlas Collab");
  await page.getByLabel("Sector").fill("HR & Payroll Software");
  await page.getByRole("button", { name: "Create acquisition" }).click();
  await expect(page.getByRole("heading", { name: "Documents", exact: true })).toBeVisible();
  const base = page.url().replace(/\/documents$/, "");

  // Setup: the IM is shared, and Ben joins as functional lead.
  await page.getByLabel(/PDF, Word or Excel files/).setInputFiles(IM);
  await page.getByRole("button", { name: "Upload" }).click();
  await expect(page.getByText(/Uploaded "02-information-memorandum"/)).toBeVisible();
  await page.getByLabel("Who can see 02-information-memorandum").selectOption("SHARED");
  await expect(page.getByRole("status").filter({ hasText: "Saved." })).toBeVisible();
  await page.goto(`${base}/team`);
  await page.getByLabel("Person", { exact: true }).selectOption({ label: "Ben Okafor (functional.lead@northbridge.example)" });
  await page.getByLabel("Role", { exact: true }).selectOption({ label: "Functional lead" });
  await page.getByRole("button", { name: "Add to team" }).click();
  await expect(page.getByText("Added Ben Okafor as Functional lead.")).toBeVisible();

  // 1. On a fact: comment mentioning Ben, and ask him to review it by a date.
  await page.goto(`${base}/documents`);
  await page.getByRole("listitem").filter({ hasText: "02-information-memorandum.pdf" }).getByRole("link", { name: /^Review \d+ facts?$/ }).click();
  await page.getByTestId("fact-revenue").first().getByRole("link", { name: "Comments and history" }).click();
  await expect(page.getByRole("heading", { name: "Comments", exact: true })).toBeVisible();
  await page.getByLabel("Comment").fill("Does this match the management accounts?");
  await page.getByLabel("@Ben Okafor").check();
  await page.getByRole("button", { name: "Post comment" }).click();
  await expect(page.getByText("Comment added; 1 person notified.")).toBeVisible();
  await expect(page.getByRole("list", { name: "Comments" })).toContainText("mentioned @Ben Okafor");
  await page.getByLabel("Reviewer").selectOption({ label: "Ben Okafor" });
  await page.getByLabel("By (optional)").fill("2027-01-15");
  await page.getByLabel("What should they check? (optional)").fill("Revenue against the accounts");
  await page.getByRole("button", { name: "Ask for review" }).click();
  await expect(page.getByText("Asked Ben Okafor to review this.")).toBeVisible();
  const recordUrl = page.url();

  // 2. Ben sees two notifications and the review in My actions; he marks it reviewed.
  await signOut(page);
  await signIn(page, LEAD);
  await expect(page.getByRole("link", { name: "Notifications, 2 unread" })).toBeVisible();
  const myActions = page.getByRole("list", { name: "My actions" });
  await expect(myActions).toContainText("Review a fact for Alex Morgan");
  await expect(myActions).toContainText("by 15 Jan");
  await myActions.getByRole("link", { name: /Review a fact/ }).click();
  await expect(page).toHaveURL(recordUrl);
  await page.getByLabel("Note for them (optional)").fill("Matches the FY2025 accounts");
  await page.getByRole("button", { name: "Mark as reviewed" }).click();
  await expect(page.getByRole("list", { name: "Review requests" })).toContainText("Reviewed");
  await expect(page.getByRole("button", { name: "Mark as reviewed" })).toHaveCount(0);
  await page.goto("/notifications");
  await page.getByRole("button", { name: "Mark all as read" }).click();
  await expect(page.getByText("0 unread")).toBeVisible();
  await page.goto("/");
  await expect(page.getByText("Nothing is waiting for you.")).toBeVisible();

  // 3. Alex is told; opening the notification goes to the record, where the review shows as done.
  await signOut(page);
  await signIn(page);
  await page.getByRole("link", { name: "Notifications, 1 unread" }).click();
  await page.getByRole("link", { name: /Ben Okafor finished reviewing fact/ }).click();
  await expect(page).toHaveURL(recordUrl);
  await expect(page.getByRole("list", { name: "Review requests" })).toContainText("Matches the FY2025 accounts");
  await expect(page.getByRole("link", { name: "Notifications", exact: true })).toBeVisible();
});
