import assert from "node:assert/strict";
import { translateFor } from "@openbot/i18n";
import { chromium, type Page } from "playwright-core";
import { argument, writeReport } from "./channel-e2e-support";

const storybook = argument("storybook");
assert.ok(storybook, "Pass --storybook=<url> with the URL that bun run storybook reports.");

const t = translateFor("en");
const browser = await chromium.launch();
const report: { checked: string[]; passed: boolean } = { checked: [], passed: false };
const agentRuns = ["Email Watch", "Quiet Watch", "Current Watch", "Queued Watch"];
const channelRuns = ["Channel Watch", "Channel Current Watch"];

async function openChat(page: Page, name: "Chief" | "Routine channel"): Promise<void> {
  const sidebar = page.getByRole("navigation", { name: t("sidebar.nav.label") });
  await sidebar
    .getByRole("button", { name: new RegExp(`^${name}[,.]`) })
    .first()
    .click({ timeout: 120_000 });
  const composer = name === "Chief" ? t("composer.placeholder.message", { name }) : t("channel.composer.label");
  await page.getByRole("textbox", { name: composer, exact: true }).waitFor();
}

async function togglePreference(page: Page, previous: boolean): Promise<void> {
  const rail = page.getByRole("navigation", { name: t("app.rail.label"), exact: true });
  await rail.getByRole("button", { name: t("app.rail.settings"), exact: true }).click();
  const heading = page.getByRole("heading", { level: 1, name: t("app.settingsPage.title"), exact: true });
  await heading.waitFor();
  const general = page.getByRole("tab", { name: t("settings.tab.general.title"), exact: true });
  if (await general.isVisible()) await general.click();
  const setting = page.getByRole("switch", { name: t("settings.hideRoutineRuns.title"), exact: true });
  assert.equal(await setting.isChecked(), previous);
  await page.getByText(t("settings.hideRoutineRuns.title"), { exact: true }).click();
  assert.equal(await setting.isChecked(), !previous);
  await heading.focus();
  await page.keyboard.press("Escape");
  await heading.waitFor({ state: "hidden" });
}

try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, reducedMotion: "reduce" });
  await page.goto(`${storybook}/iframe.html?id=conversation-routine-run-visibility--routine-chats&viewMode=story`, {
    timeout: 120_000,
  });
  const chat = page.getByRole("main", { name: t("conversation.view.label") });
  const text = (value: string) => chat.getByText(value, { exact: true });
  const shown = async (values: readonly string[]) => {
    for (const value of values) await text(value).waitFor();
  };
  const hidden = async (values: readonly string[]) => {
    for (const value of values) await text(value).waitFor({ state: "hidden" });
  };

  await openChat(page, "Chief");
  await shown(agentRuns);
  await openChat(page, "Routine channel");
  await shown(channelRuns);
  report.checked.push("off by default in both chats");

  await togglePreference(page, false);
  await openChat(page, "Routine channel");
  await hidden(channelRuns);
  await shown(["Channel Failed Watch", "Channel Approval Watch", "The weekly summary is ready."]);
  await chat.getByRole("button", { name: t("prompt.approval.allow"), exact: true }).waitFor();
  report.checked.push("channel report, failure and pending approval");

  await openChat(page, "Chief");
  await hidden([...agentRuns, "Quiet result for the run details."]);
  await shown(["Failed Watch", "Pending Watch", "Skipped Watch", "Three new messages need a reply."]);
  report.checked.push("direct report, failure, attention and cancelled run");

  await page.reload();
  await openChat(page, "Chief");
  await shown(["Three new messages need a reply."]);
  await hidden(agentRuns);
  report.checked.push("preference persists across reload");

  await togglePreference(page, true);
  await openChat(page, "Chief");
  await shown(agentRuns);
  await openChat(page, "Routine channel");
  await shown(channelRuns);
  report.checked.push("past run rows restored in both chats");
  report.passed = true;
} finally {
  writeReport("routine-run-visibility-e2e", report);
  await browser.close();
}
