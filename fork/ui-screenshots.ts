// Takes pictures of the fork's UI stories, so a design check and a release decision can look at the
// real rendering and not at a diff. GitHub runs it on every pull request (fork-check.yml) and keeps
// the pictures as the artifact "fork-ui-screenshots". It never runs on hp. See fork/README.md.
//
// Usage: bun fork/ui-screenshots.ts --storybook=<url of a built Storybook> --out=<folder>
import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import { chromium, type Page } from "playwright-core";

interface Shot {
  name: string;
  story: string;
  // The channel or chat to open in the sidebar of the story's app, by the start of its name.
  open?: string;
  // Wait for this text before the picture.
  ready?: string;
  // Extra pictures after a wait, for stories that change by themselves.
  laterMs?: number[];
  scrollToEnd?: string;
  click?: string;
}

const SHOTS: Shot[] = [
  {
    name: "channel-work-line-one-job",
    story: "conversation-channel-sub-task-status--one-job",
    open: "Sub-task review",
    ready: "Research is working",
  },
  {
    name: "channel-work-line-two-agents",
    story: "conversation-channel-sub-task-status--two-agents",
    open: "Sub-task review",
    ready: "are working",
  },
  {
    name: "channel-work-line-stopped",
    story: "conversation-channel-sub-task-status--in-progress",
    open: "Sub-task review",
    ready: "job stopped",
  },
  {
    name: "channel-work-line-opened",
    story: "conversation-channel-sub-task-status--live-status",
    open: "Sub-task review",
    ready: "job stopped",
    click: "Show the jobs",
    scrollToEnd: ".channel-work-scroll",
  },
  {
    name: "channel-hand-off-card",
    story: "conversation-channel-hand-off-card--hand-offs",
    open: "Hand-off review",
    ready: "Design check of the report layout",
  },
  { name: "routine-run-visibility", story: "conversation-routine-run-visibility--routine-chats" },
  { name: "channel-direct-chat-activity", story: "conversation-channel-direct-chat-activity--active" },
];

function argument(name: string): string | undefined {
  const prefix = `--${name}=`;
  return process.argv.find((value) => value.startsWith(prefix))?.slice(prefix.length);
}

const storybook = argument("storybook");
const out = argument("out") ?? "fork-ui-screenshots";
if (!storybook) throw new Error("Pass --storybook=<url> of a built Storybook.");
await mkdir(out, { recursive: true });

async function capture(page: Page, file: string): Promise<void> {
  await page.screenshot({ path: join(out, `${file}.png`) });
  console.log(`Saved ${file}.png`);
}

const browser = await chromium.launch();
const failures: string[] = [];
try {
  // The story app takes its theme from its own setting, not from the browser, so a "light" browser
  // gives the same dark picture. Dark only, until a story can switch the theme.
  for (const scheme of ["dark"] as const) {
    for (const shot of SHOTS) {
      const page = await browser.newPage({
        viewport: { width: 1440, height: 900 },
        colorScheme: scheme,
        reducedMotion: "reduce",
      });
      const file = `${shot.name}-${scheme}`;
      try {
        await page.goto(`${storybook}/iframe.html?id=${shot.story}&viewMode=story`, { timeout: 120_000 });
        if (shot.open) {
          const entry = page.getByRole("button", { name: new RegExp(`^${shot.open}[,.]`) }).first();
          await entry.click({ timeout: 120_000 });
        }
        if (shot.ready) await page.getByText(shot.ready).first().waitFor({ timeout: 60_000 });
        if (shot.click)
          await page
            .getByRole("button", { name: new RegExp(shot.click) })
            .first()
            .click();
        await page.waitForTimeout(1_500);
        await capture(page, file);
        if (shot.scrollToEnd) {
          await page
            .locator(shot.scrollToEnd)
            .first()
            .evaluate((element) => {
              element.scrollTop = element.scrollHeight;
            });
          await page.waitForTimeout(500);
          await capture(page, `${file}-end`);
        }
        let waited = 0;
        for (const [index, later] of (shot.laterMs ?? []).entries()) {
          await page.waitForTimeout(later - waited);
          waited = later;
          await capture(page, `${file}-later-${index + 1}`);
        }
      } catch (error) {
        failures.push(`${file}: ${error instanceof Error ? error.message.split("\n", 1)[0] : String(error)}`);
        await capture(page, `${file}-FAILED`).catch(() => undefined);
      } finally {
        await page.close();
      }
    }
  }
} finally {
  await browser.close();
}
if (failures.length > 0) {
  console.error(`These pictures failed:\n${failures.join("\n")}`);
  process.exit(1);
}
