import { readFile } from "node:fs/promises";
import JSZip from "jszip";
import { signIn, openExports, openStudio } from "./helpers";
import { expect, test, type Page } from "@playwright/test";

const PD = "portfolio.director@northbridge.example";

async function signOut(page: Page) {
  await page.goto("/settings");
  await page.getByRole("button", { name: "Sign out" }).click();
  await expect(page.getByRole("heading", { name: "Sign in" })).toBeVisible();
}

test("Presentation Studio: outline, sections, titles, warnings, Excel export and approval rules", async ({ page }) => {
  test.setTimeout(120_000);
  await signIn(page);
  await page.goto("/acquisitions/new");
  await page.getByLabel("Code name").fill("Project Atlas Studio");
  await page.getByLabel("Sector").fill("HR & Payroll Software");
  await page.getByRole("button", { name: "Create acquisition" }).click();
  await expect(page.getByRole("heading", { name: "Documents", exact: true })).toBeVisible();
  const base = page.url().replace(/\/documents$/, "");
  await page.goto(`${base}/team`);
  await page.getByLabel("Person", { exact: true }).selectOption({ label: "Sam Patel (portfolio.director@northbridge.example)" });
  await page.getByLabel("Role", { exact: true }).selectOption({ label: "Portfolio Director" });
  await page.getByRole("button", { name: "Add to team" }).click();
  await expect(page.getByText("Added Sam Patel as Portfolio Director.")).toBeVisible();

  // 1. The outline lists all 27 slides in six sections; a whole section can be left out of exports.
  await openStudio(page, base);
  const outline = page.getByRole("list", { name: "Outline" });
  await expect(outline).toContainText("Acquisition overview");
  await expect(outline).toContainText("26. Success metrics and accountability");
  await page.getByRole("button", { name: "Leave out all of Acquisition overview" }).click();
  await expect(page.getByRole("list", { name: "Review warnings" })).toContainText("4 slides are left out of exports.");
  await expect(page.getByText("23 of 27 slides go into exports.")).toBeVisible();
  await page.getByRole("button", { name: "Include slide 2" }).click();
  await expect(page.getByRole("list", { name: "Review warnings" })).toContainText("3 slides are left out of exports.");

  // 2. A person rewords a title; the slide says so, and the warning list too.
  await outline.getByRole("button", { name: /^9\. / }).click();
  const s9 = page.getByTestId("slide-9");
  const title = s9.getByLabel("Title for slide 9");
  await title.fill("Something I change my mind about");
  await title.press("Escape");
  await expect(title).not.toHaveValue("Something I change my mind about");
  await title.fill("Risks the board should watch");
  await title.press("Enter");
  await expect(s9).toContainText("Title written by Alex Morgan");
  await expect(title).toHaveValue("Risks the board should watch");
  await expect(outline).toContainText("9. Risks the board should watch");
  await expect(page.getByRole("list", { name: "Review warnings" })).toContainText("Title written by Alex Morgan, not built from the records.");

  // 3. The slide tables download as Excel...
  await openExports(page);
  const download = page.waitForEvent("download");
  await page.getByRole("link", { name: "Download Excel tables" }).click();
  expect((await download).suggestedFilename()).toBe("Project-Atlas-Studio-deck-tables.xlsx");
  // ...and as a PDF (milestone 8).
  const pdf = page.waitForEvent("download");
  await page.getByRole("link", { name: "Download PDF tables" }).click();
  expect((await pdf).suggestedFilename()).toBe("Project-Atlas-Studio-deck-tables.pdf");

  // ...and the deck is saved as a new file on this PC (tests don't start PowerPoint).
  await page.getByRole("button", { name: "Open in PowerPoint" }).click();
  const saved = page.getByRole("status").filter({ hasText: "The deck was saved" });
  await expect(saved).toContainText(/Project-Atlas-Studio-deck-not-approved-.*-A2IK-[0-9A-F]{8}\.pptx/);
  const deckPath = (await saved.innerText()).split("Open it yourself from ")[1].trim();

  // An unedited copy comes back clean; an edited one lists what changed, and the Studio stays as it was.
  const returned = page.getByLabel("Returned PowerPoint file");
  await returned.setInputFiles(deckPath);
  await page.getByRole("button", { name: "Check this deck" }).click();
  await expect(page.getByText("No words or figures were changed.")).toBeVisible();
  const zip = await JSZip.loadAsync(await readFile(deckPath));
  for (const name of Object.keys(zip.files).filter((n) => /^ppt\/slides\/slide\d+\.xml$/.test(n))) {
    const xml = await zip.file(name)!.async("string");
    zip.file(name, xml.replace("Risks the board should watch", "Only 2 small risks"));
  }
  await returned.setInputFiles({ name: "edited.pptx", mimeType: "application/octet-stream", buffer: await zip.generateAsync({ type: "nodebuffer" }) });
  await page.getByRole("button", { name: "Check this deck" }).click();
  await expect(page.getByRole("table", { name: "Changes in the returned deck" })).toContainText("Risks the board should watchOnly 2 small risks");
  await page.screenshot({ path: "test-results/studio-tools.png" });
  await page.reload(); // the address keeps the slide you were on
  await expect(title).toHaveValue("Risks the board should watch");
  await s9.getByRole("button", { name: "Use the built title" }).click();
  await expect(title).not.toHaveValue("Risks the board should watch");

  // 4. The Portfolio Director can't approve a deck that still has draft slides.
  await signOut(page);
  await signIn(page, PD);
  await openStudio(page, base);
  await expect(page.getByText("Not approved yet")).toBeVisible();
  await page.getByRole("button", { name: "Approve this version" }).click();
  await expect(page.getByRole("alert").filter({ hasText: "are still draft" })).toContainText("Approve their records or leave them out first.");
});
