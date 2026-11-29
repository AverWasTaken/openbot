import assert from "node:assert/strict";
import { translateFor } from "@openbot/i18n";
import { chromium } from "playwright-core";
import { argument, writeReport } from "./channel-e2e-support";

const storybook = argument("storybook");
assert.ok(storybook, "Pass --storybook=<url> with the URL that bun run storybook reports.");

const t = translateFor("en");
const browser = await chromium.launch();
const report: { sidebar: string[]; conversation: string[]; passed: boolean } = {
  sidebar: [],
  conversation: [],
  passed: false,
};

try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, reducedMotion: "reduce" });
  await page.goto(`${storybook}/iframe.html?id=conversation-channel-direct-chat-activity--active&viewMode=story`);
  const sidebar = page.getByRole("navigation", { name: t("sidebar.nav.label") });
  const row = (name: string) => sidebar.getByRole("button", { name: new RegExp(`^${name},`) }).first();
  const chat = page.getByRole("main", { name: t("conversation.view.label") });

  const filter = page.getByRole("button", { name: t("sidebar.filter.button"), exact: true });
  await filter.click();
  const working = page.getByRole("menuitemcheckbox", { name: new RegExp(`^${t("sidebar.filter.working")}`) });
  await working.click();
  await page.keyboard.press("Escape");
  await row("Research").waitFor();
  await row("Sales Outbound").waitFor();
  assert.equal(await row("Chief").count(), 0, "Channel-only work must stay out of the Working filter.");
  report.sidebar.push("direct chat and concurrent work");

  await page.getByRole("button", { name: t("sidebar.filter.buttonActive", { count: 1 }) }).click();
  await working.click();
  await page.keyboard.press("Escape");

  for (const name of ["Research", "Sales Outbound", "Chief"]) {
    await row(name).click();
    await chat.getByRole("textbox", { name: t("composer.placeholder.message", { name }), exact: true }).waitFor();
    const status = chat.getByRole("status", { name: new RegExp(`^${name} is working:`) });
    const stop = chat.getByRole("button", { name: t("composer.send.stop"), exact: true });
    if (name === "Chief") {
      assert.equal(await status.count(), 0, "Channel-only work must stay out of the direct chat.");
      assert.equal(await stop.count(), 0, "The direct chat must not offer to stop channel work.");
    } else {
      await status.waitFor();
      await stop.waitFor();
    }
    report.conversation.push(name);
  }
  report.passed = true;
} finally {
  writeReport("channel-direct-chat-activity-e2e", report);
  await browser.close();
}
