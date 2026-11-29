import assert from "node:assert/strict";
import { translateFor } from "@openbot/i18n";
import { chromium } from "playwright-core";
import { argument, writeReport } from "./channel-e2e-support";

const storybook = argument("storybook");
assert.ok(storybook, "Pass --storybook=<url> with the URL that bun run storybook reports.");
const t = translateFor("en");
const browser = await chromium.launch();
const report: { checked: string[]; passed: boolean } = { checked: [], passed: false };

try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, reducedMotion: "reduce" });
  await page.goto(`${storybook}/iframe.html?id=conversation-channel-sub-task-status--in-progress&viewMode=story`, {
    timeout: 120_000,
  });
  const navigation = page.getByRole("navigation", { name: t("sidebar.nav.label") });
  const channel = navigation.getByRole("button", { name: /^Sub-task review[,.]/ }).first();
  await channel.click({ timeout: 120_000 });
  const header = page.getByRole("button", { name: /^Waiting for sub-tasks/ });
  const panelId = await header.getAttribute("aria-controls");
  assert.ok(panelId, "The sub-task header controls its list.");
  const panel = page.locator(`[id="${panelId}"]`);
  const assignment = "Verify the revenue numbers";
  const running = panel.getByRole("listitem").filter({ has: page.getByRole("button", { name: /^Stop Research$/ }) });
  await running.waitFor();
  const preview = running.locator(".awaiting-replies-preview");
  assert.equal(await preview.textContent(), assignment);
  assert.equal(await running.getAttribute("aria-description"), assignment);
  report.checked.push("running before first status");

  for (const [instruction, displayed] of [
    ["List the leads by region", "List the leads by region"],
    ["Confirm the report date", "I confirmed the date."],
    ["Check the archived copy", "The archive is offline."],
    ["Compare the regional totals", t("chat.awaiting.subtasks")],
  ] as const) {
    const row = panel.getByRole("listitem").filter({ has: page.getByText(displayed, { exact: true }) });
    assert.equal(await row.getAttribute("aria-description"), instruction);
    report.checked.push(instruction);
  }
  await page.getByText("Stopped by the user.", { exact: true }).waitFor();
  assert.equal(await panel.getByText("Find the original spreadsheet", { exact: true }).count(), 0);
  report.checked.push("paused task stays in the stopped card");

  const activity = page.getByRole("region", { name: t("chat.activity.current"), exact: true });
  const updates = [
    ["I am checking the `spreadsheet`.", "I am checking the spreadsheet."],
    ["I am comparing it with the **invoices**.", "I am comparing it with the invoices."],
  ] as const;
  for (const [index, [raw, expected]] of updates.entries()) {
    await page.evaluate(() => window.dispatchEvent(new Event("story-subtask-status-update")));
    await preview.filter({ hasText: expected }).waitFor();

    if (index === 0) await activity.getByRole("button", { name: t("chat.steps.show") }).click();
    const steps = page.getByRole("region", { name: t("chat.steps.list"), exact: true });
    const dropdownStatus = steps.getByRole("listitem").last().filter({ hasText: raw });
    await dropdownStatus.waitFor();
    assert.equal(await preview.textContent(), expected);
    assert.ok((await dropdownStatus.ariaSnapshot()).includes(raw), "The dropdown still shows the original status.");
    report.checked.push(expected);
  }

  const tooltip = page.getByRole("tooltip").filter({ hasText: assignment });
  await running.getByText("Research", { exact: true }).hover();
  await tooltip.waitFor();
  await channel.hover();
  await tooltip.waitFor({ state: "hidden" });
  await header.focus();
  await page.keyboard.press("Tab");
  assert.ok(await running.evaluate((element) => element === document.activeElement));
  await tooltip.waitFor();
  assert.equal(await running.getAttribute("aria-description"), assignment);
  assert.deepEqual(
    await preview.evaluate((element) => {
      const style = getComputedStyle(element);
      return [style.whiteSpace, style.textOverflow, style.overflow];
    }),
    ["nowrap", "ellipsis", "hidden"],
  );
  await page.keyboard.press("Escape");
  await tooltip.waitFor({ state: "hidden" });
  report.checked.push(
    "assignment on row hover and keyboard focus, with an accessible description and single-line ellipsis",
  );
  await page.getByRole("button", { name: /^Stop Research$/ }).waitFor();
  report.passed = true;
} finally {
  writeReport("channel-subtask-status-e2e", report);
  await browser.close();
}
