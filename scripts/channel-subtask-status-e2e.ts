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
  await navigation
    .getByRole("button", { name: /^Sub-task review[,.]/ })
    .first()
    .click({ timeout: 120_000 });
  const header = page.getByRole("button", { name: /^Waiting for sub-tasks/ });
  const panelId = await header.getAttribute("aria-controls");
  assert.ok(panelId, "The sub-task header controls its list.");
  const panel = page.locator(`[id="${panelId}"]`);
  const running = panel.getByTitle("Verify the revenue numbers", { exact: true });
  await page.getByText("Verify the revenue numbers", { exact: true }).waitFor();
  assert.equal(await running.textContent(), "Verify the revenue numbers");
  report.checked.push("running before first status");

  for (const [assignment, displayed] of [
    ["List the leads by region", "List the leads by region"],
    ["Confirm the report date", "I confirmed the date."],
    ["Check the archived copy", "The archive is offline."],
    ["Compare the regional totals", t("chat.awaiting.subtasks")],
  ] as const) {
    assert.equal(await panel.getByTitle(assignment, { exact: true }).textContent(), displayed);
    report.checked.push(assignment);
  }
  await page.getByText("Stopped by the user.", { exact: true }).waitFor();
  assert.equal(await panel.getByTitle("Find the original spreadsheet", { exact: true }).count(), 0);
  report.checked.push("paused task stays in the stopped card");

  const activity = page.getByRole("region", { name: t("chat.activity.current"), exact: true });
  for (const [index, expected] of [
    "I am checking the spreadsheet.",
    "I am comparing it with the invoices.",
  ].entries()) {
    await page.evaluate(() => window.dispatchEvent(new Event("story-subtask-status-update")));
    await running
      .getByText(expected, { exact: true })
      .or(running.filter({ hasText: expected }))
      .waitFor();

    if (index === 0) await activity.getByRole("button", { name: t("chat.steps.show") }).click();
    const steps = page.getByRole("region", { name: t("chat.steps.list"), exact: true });
    const lastStatus = steps.getByRole("listitem").last();
    await lastStatus.filter({ hasText: expected }).waitFor();
    assert.equal(await running.textContent(), expected);
    assert.ok((await lastStatus.ariaSnapshot()).includes(expected), "The dropdown exposes the same status.");
    report.checked.push(expected);
  }
  await page.getByRole("button", { name: /^Stop Research$/ }).waitFor();
  report.passed = true;
} finally {
  writeReport("channel-subtask-status-e2e", report);
  await browser.close();
}
