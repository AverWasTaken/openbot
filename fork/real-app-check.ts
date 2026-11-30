import { existsSync, readFileSync } from "node:fs";
import { chmod, mkdir, rm, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import type { ChannelPage, ChannelTask } from "@openbot/contracts/ipc";
import { isDynamicRecord, isString } from "@openbot/contracts/runtime-values";
import { translateFor } from "@openbot/i18n";
import { createOpenBotLogger } from "@openbot/logging";
import { type Browser, chromium, type Locator, type Page } from "playwright-core";
import { ChannelClient } from "../scripts/channel-e2e-support";
import { ensureBenchAuthApi, signInBenchAccount } from "../scripts/dev-automation/bench-auth";
import { type BenchApp, launchBenchApp } from "../scripts/dev-automation/bench-launch";
import { verifyBrowserOwnership } from "../scripts/dev-automation/cdp-client";
import { resolveDevelopmentAppDataRoot } from "../scripts/development-state-paths";
import { seedDevelopmentState } from "../scripts/seed-dev-state";
import { developmentInstanceIdForWorktree } from "../src/main/development-profile";

const NAME = "real-app-check";
const ROOT = resolve(import.meta.dirname, "..");
const OUT = join(ROOT, ".openbot-build", NAME);
const RUN = join(OUT, "run");
const HOME = join(RUN, "home");
const STATE = join(RUN, "fake-codex");
const INSTANCE_ID = developmentInstanceIdForWorktree(`${ROOT}#${NAME}`);
const LEAD = "chief";
const WORKER = "research";
const CHANNEL_NAME = "Real app check";
const READY_MS = 120_000;
const STEP_MS = 180_000;
const english = translateFor("en");
const logger = createOpenBotLogger(NAME, (line) => process.stderr.write(`${line}\n`), "info");

const FAKE_CODEX = `#!/usr/bin/env node
const fs = require("node:fs");
const path = require("node:path");
if (process.argv.includes("--version")) {
  process.stdout.write("codex-cli 0.160.1\\n");
  process.exit(0);
}
const STATE = process.env.OPENBOT_REAL_APP_STATE;
const WORKER = process.env.OPENBOT_REAL_APP_WORKER;
const log = (entry) => fs.appendFileSync(path.join(STATE, "codex.jsonl"), JSON.stringify({ at: Date.now(), ...entry }) + "\\n");
const has = (name) => fs.existsSync(path.join(STATE, name));
const mark = (name) => fs.writeFileSync(path.join(STATE, name), String(Date.now()));
const config = { config: { mcp_servers: {} }, layers: [{ name: { type: "user", file: "/fake/.codex/config.toml", profile: null }, version: "1", config: { mcp_servers: {} } }] };
const prefix = "p" + process.pid + "-";
let buffer = "";
let threads = 0;
let turns = 0;
let items = 0;
const calls = new Map();
process.stdout.on("error", (error) => {
  if (error.code === "EPIPE") process.exit(0);
  throw error;
});
const write = (message) => process.stdout.write(JSON.stringify(message) + "\\n");
const assignment = (text) => {
  const found = [...text.matchAll(/Current assignment(?:, again)?:\\n([\\s\\S]*?)(?:\\nExpected result:|\\n\\n|$)/g)];
  return found.length > 0 ? found[found.length - 1][1] : text;
};
const answerText = (threadId, turnId, text) => {
  const id = "message-" + turnId + "-" + ++items;
  write({ method: "item/started", params: { threadId, turnId, item: { type: "agentMessage", id, text: "", phase: "final_answer" } } });
  write({ method: "item/agentMessage/delta", params: { threadId, turnId, itemId: id, delta: text } });
  write({ method: "item/completed", params: { threadId, turnId, item: { type: "agentMessage", id, text, phase: "final_answer" } } });
};
const finish = (turn, text) => {
  if (text) answerText(turn.threadId, turn.turnId, text);
  write({ method: "turn/completed", params: { threadId: turn.threadId, turn: { id: turn.turnId, status: "completed" } } });
  log({ turnEnded: turn.turnId, role: turn.role });
};
const status = (turn, text) => {
  const id = "reasoning-" + turn.turnId + "-" + ++items;
  write({ method: "item/started", params: { threadId: turn.threadId, turnId: turn.turnId, item: { type: "reasoning", id, summary: [], content: [] } } });
  write({ method: "item/reasoning/summaryTextDelta", params: { threadId: turn.threadId, turnId: turn.turnId, itemId: id, delta: text, summaryIndex: 0 } });
  write({ method: "item/completed", params: { threadId: turn.threadId, turnId: turn.turnId, item: { type: "reasoning", id, summary: [text], content: [] } } });
};
const narrate = (turn, text) => {
  const id = "msg_" + Date.now().toString(16) + (++items).toString(16);
  write({ method: "item/started", params: { threadId: turn.threadId, turnId: turn.turnId, item: { type: "agentMessage", id, text: "", phase: "commentary" } } });
  write({ method: "item/agentMessage/delta", params: { threadId: turn.threadId, turnId: turn.turnId, itemId: id, delta: text } });
  write({ method: "item/completed", params: { threadId: turn.threadId, turnId: turn.turnId, item: { type: "agentMessage", id, text, phase: "commentary" } } });
};
const helper = (title, state, startedAt) => ({
  id: "helper-" + title.toLowerCase().replace(/[^a-z]+/g, "-"),
  title,
  agentType: "general-purpose",
  prompt: null,
  status: state,
  startedAt,
  endedAt: state === "running" ? null : new Date().toISOString(),
  steps: [],
  error: null,
});
const helpers = (turn, running) => {
  const startedAt = new Date(Date.now() - 60000).toISOString();
  const subagents = [
    helper("Compare the layout with the brief", running ? "running" : "completed", startedAt),
    helper("Check the table spacing", "completed", startedAt),
    helper("Check the dark theme colors", running ? "completed" : "failed", startedAt),
  ];
  write({ method: "turn/subagents/updated", params: { threadId: turn.threadId, turnId: turn.turnId, subagents } });
};
const call = (turn, name, args, after) => {
  const id = "tool-" + turn.turnId + "-" + ++items;
  calls.set(id, { turn, after });
  log({ toolCall: name, turnId: turn.turnId, args });
  write({
    id,
    method: "item/tool/call",
    params: { threadId: turn.threadId, turnId: turn.turnId, callId: "call-" + id, namespace: "openbot", tool: "tool_call", arguments: { name: "openbot." + name, arguments: args } },
  });
};
const waitFor = (name, done) => {
  const timer = setInterval(() => {
    if (!has(name)) return;
    clearInterval(timer);
    done();
  }, 500);
};
const source = (text) => (text.match(/"sourceMessageIds":\\["([^"]+)"/) || [])[1];
const results = (text) => [...new Set(text.match(/channel-result-[A-Za-z0-9-]+-revision-\\d+/g) || [])];
const JOB_A = "Check the report layout\\nREALAPP-JOB-A Compare the report layout with the brief in /home/team/briefs/report-layout.md and list concrete fixes for the charts and the table spacing.";
const JOB_B = "Fix the chart timings\\nREALAPP-JOB-B After the layout check: the chart animation runs twice on load. Find why and fix it.";
const lead = (turn, text) => {
  const done = results(text);
  if (done.length === 0) {
    turn.role = "lead-hand-off";
    const sourceMessageIds = [source(text)].filter(Boolean);
    const job = (task) => ({ recipientAgentId: WORKER, task, expectedResult: "A short list of fixes.", sourceMessageIds });
    return call(turn, "channel_assign", job(JOB_A), () =>
      call(turn, "channel_assign", job(JOB_B), () => finish(turn, "Research has both jobs.")),
    );
  }
  if (!has("note-sent")) {
    turn.role = "lead-note";
    mark("note-sent");
    return call(turn, "channel_reply", { messageId: done[0], text: "REALAPP-NOTE Use the colors from the brand page." }, () => finish(turn, ""));
  }
  turn.role = "lead-final";
  return finish(turn, "The report is polished: the layout fixes and the chart timing fix are in.");
};
const startTurn = (turn, text) => {
  const job = assignment(text);
  log({ turnStarted: turn.turnId, assignment: job.slice(0, 120) });
  if (job.includes("REALAPP-NOTE")) {
    turn.role = "note";
    return setTimeout(() => finish(turn, "I will use the colors from the brand page."), 1500);
  }
  if (job.includes("REALAPP-JOB-A")) {
    turn.role = "job-a";
    narrate(turn, "REALAPP-FIRST Sure, I'll compare the report layout with the brief and come back with the fixes.");
    status(turn, "**Checking the report layout**\\n\\n**Comparing the table spacing with the brief**");
    helpers(turn, true);
    mark("job-a-running");
    return waitFor("release-job-a", () => {
      helpers(turn, false);
      call(turn, "channel_result", { text: "The layout needs two fixes: wider table rows and one chart color." }, () => finish(turn, ""));
    });
  }
  if (job.includes("REALAPP-JOB-B")) {
    turn.role = "job-b";
    status(turn, "**Finding the double chart animation**");
    return setTimeout(
      () => call(turn, "channel_result", { text: "The chart animation now runs once." }, () => finish(turn, "")),
      4000,
    );
  }
  if (job.includes("REALAPP-REQUEST")) return lead(turn, text);
  turn.role = "other";
  return setTimeout(() => finish(turn, "Ok."), 200);
};
const answer = (message) => {
  const params = message.params || {};
  switch (message.method) {
    case "initialize": return write({ id: message.id, result: {} });
    case "account/read": return write({ id: message.id, result: { account: { type: "chatgpt", email: "codex@example.com" } } });
    case "account/rateLimits/read": return write({ id: message.id, result: { rateLimits: { limitId: "codex", primary: null, secondary: null }, rateLimitsByLimitId: null } });
    case "model/list": return write({ id: message.id, result: { data: [{ model: "gpt-5.5", displayName: "GPT-5.5", supportedReasoningEfforts: [{ reasoningEffort: "low" }], defaultReasoningEffort: "low" }] } });
    case "plugin/list": return write({ id: message.id, result: { marketplaces: [] } });
    case "config/read": return write({ id: message.id, result: config });
    case "config/batchWrite": return write({ id: message.id, result: {} });
    case "thread/start": return write({ id: message.id, result: { thread: { id: prefix + "thread-" + ++threads, turns: [] } } });
    case "thread/resume": return write({ id: message.id, result: { thread: { id: params.threadId, turns: [] } } });
    case "thread/unsubscribe": return write({ id: message.id, result: { status: "Unsubscribed" } });
    case "thread/name/set":
    case "thread/archive":
    case "thread/unarchive": return write({ id: message.id, result: {} });
    case "thread/backgroundTerminals/list":
    case "thread/turns/list":
    case "thread/items/list": return write({ id: message.id, result: { data: [], nextCursor: null } });
    case "thread/read": return write({ id: message.id, result: { thread: { id: params.threadId, turns: [] } } });
    case "turn/start": {
      const turn = { threadId: params.threadId, turnId: prefix + "turn-" + ++turns, role: "" };
      const text = (params.input || []).map((item) => item.text || "").join("\\n");
      write({ id: message.id, result: { turn: { id: turn.turnId, status: "inProgress", items: [] } } });
      write({ method: "turn/started", params: { threadId: turn.threadId, turn: { id: turn.turnId } } });
      return startTurn(turn, text);
    }
    case "turn/interrupt":
      write({ id: message.id, result: {} });
      return write({ method: "turn/completed", params: { threadId: params.threadId, turn: { id: params.turnId, status: "interrupted" } } });
    default:
      return write({ id: message.id, error: { code: -32601, message: "Method not found: " + message.method } });
  }
};
process.stdin.setEncoding("utf8");
process.stdin.on("data", (chunk) => {
  buffer += chunk;
  let newline = buffer.indexOf("\\n");
  while (newline >= 0) {
    const line = buffer.slice(0, newline);
    buffer = buffer.slice(newline + 1);
    if (line) {
      const message = JSON.parse(line);
      if (message.method && message.id !== undefined) answer(message);
      else if (!message.method && calls.has(message.id)) {
        const pending = calls.get(message.id);
        calls.delete(message.id);
        log({ toolResult: message.id, result: message.result ?? null, error: message.error ?? null });
        pending.after();
      }
    }
    newline = buffer.indexOf("\\n");
  }
});
`;

interface Check {
  name: string;
  passed: boolean;
  detail?: string;
}

const report: { checks: Check[]; screenshots: string[]; pageErrors: string[]; error?: string; passed: boolean } = {
  checks: [],
  screenshots: [],
  pageErrors: [],
  passed: false,
};

const delay = (ms: number) => new Promise<void>((done) => setTimeout(done, ms));
const literal = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

async function poll<T>(what: string, read: () => Promise<T | null>, timeoutMs = STEP_MS): Promise<T> {
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    const value = await read().catch(() => null);
    if (value !== null) return value;
    if (Date.now() > deadline) throw new Error(`Timed out after ${timeoutMs} ms: ${what}.`);
    await delay(500);
  }
}

function check(name: string, passed: boolean, detail?: string): void {
  report.checks.push(detail === undefined ? { name, passed } : { name, passed, detail });
  logger.info(`${passed ? "PASS" : "FAIL"} ${name}${detail ? `: ${detail}` : ""}`);
}

async function shot(page: Page, label: string, target?: Locator): Promise<void> {
  const path = join(OUT, `${label}.png`);
  await (target ?? page.locator("body")).screenshot({ path }).catch(async (error: unknown) => {
    logger.warn(`${label}: ${error instanceof Error ? error.message : String(error)}; saving the whole window`);
    await page.screenshot({ path });
  });
  report.screenshots.push(path);
}

async function step(page: Page, name: string, run: () => Promise<void>): Promise<void> {
  try {
    await run();
  } catch (error) {
    check(name, false, error instanceof Error ? error.message : String(error));
    await shot(page, `failed-${name.replace(/[^a-z0-9]+/gi, "-").toLowerCase()}`).catch(() => undefined);
  }
}

function isAppWindowUrl(url: string): boolean {
  return url.startsWith("openbot-app://app/index.html") && !url.includes("surface=");
}

async function connect(app: BenchApp): Promise<{ browser: Browser; page: Page }> {
  await poll(
    "the app window",
    async () => {
      const response = await fetch(`http://127.0.0.1:${app.remoteDebuggingPort}/json/list`);
      const targets = response.ok ? await response.json() : null;
      return Array.isArray(targets) &&
        targets.some((target) => isDynamicRecord(target) && isString(target.url) && isAppWindowUrl(target.url))
        ? true
        : null;
    },
    READY_MS,
  );
  const browser = await chromium.connectOverCDP(`http://127.0.0.1:${app.remoteDebuggingPort}`);
  if (!(await verifyBrowserOwnership(browser, app.pid))) {
    await browser.close();
    throw new Error(`The browser on :${app.remoteDebuggingPort} is not the app this run started.`);
  }
  const page = await poll(
    "the OpenBot bridge in the app window",
    async () => {
      for (const candidate of browser.contexts().flatMap((context) => context.pages()))
        if (isAppWindowUrl(candidate.url()) && (await candidate.evaluate("typeof window.openbot")) === "object")
          return candidate;
      return null;
    },
    READY_MS,
  );
  return { browser, page };
}

function fakeLog(): string[] {
  const path = join(STATE, "codex.jsonl");
  return existsSync(path) ? readFileSync(path, "utf8").split("\n").filter(Boolean) : [];
}

const workerJobs = (page: ChannelPage): ChannelTask[] =>
  page.tasks.filter((task) => task.ownerAgentId === WORKER && task.parentTaskId !== null);

async function scenario(page: Page): Promise<void> {
  const client = new ChannelClient(page);
  const conversation = page.getByRole("main", { name: english("conversation.view.label") });
  const sidebar = page.getByRole("navigation", { name: english("sidebar.nav.label") });
  const row = (name: string) => sidebar.getByRole("button", { name: new RegExp(`^${literal(name)}[,.]`) }).first();
  await page.setViewportSize({ width: 1440, height: 900 }).catch(() => undefined);
  await sidebar.waitFor({ timeout: READY_MS });
  await shot(page, "0-started");

  const agents = await client.agents();
  const names = new Map(agents.map((agent) => [agent.id, agent.name]));
  const leadName = names.get(LEAD);
  const workerName = names.get(WORKER);
  if (!leadName || !workerName) throw new Error(`The seeded agents ${LEAD} and ${WORKER} are missing.`);
  const channel = await client.create(CHANNEL_NAME, [LEAD, WORKER], LEAD);
  await row(CHANNEL_NAME).click({ timeout: READY_MS });
  const composer = page.getByRole("textbox", { name: english("channel.composer.label") });
  await composer.click({ timeout: READY_MS });
  await composer.pressSequentially(`@${leadName.slice(0, 3)}`);
  await page
    .getByRole("listbox", { name: english("composer.picker.mentionLabel") })
    .getByRole("option", { name: english("composer.picker.option.agent", { name: leadName }), exact: true })
    .click();
  await page.keyboard.insertText(" REALAPP-REQUEST Please polish the quarterly report before Friday.");
  await conversation.getByRole("button", { name: english("composer.send.message"), exact: true }).click();

  await step(page, "the lead hands off two jobs", async () => {
    const read = await poll("two jobs for the worker", async () => {
      const current = await client.read(channel.id);
      return workerJobs(current).length >= 2 ? current : null;
    });
    check("the lead hands off two jobs", true, `${workerJobs(read).length} jobs for ${workerName}`);
  });

  const card = conversation.locator(".channel-work-card");
  await step(page, "closed work line while the job runs", async () => {
    await poll("the first job to run", async () => (existsSync(join(STATE, "job-a-running")) ? true : null));
    const line = card.locator(".channel-work-line");
    await line.getByText(`${workerName} is working`).first().waitFor({ timeout: STEP_MS });
    const height = (await card.boundingBox())?.height ?? 0;
    const opened = await card.locator(".channel-work-scroll").count();
    await shot(page, "3-closed-work-line", conversation);
    check(
      "closed work line while the job runs",
      opened === 0 && height < 80,
      `${Math.round(height)} px high, ${opened} opened panels: ${(await line.innerText()).replace(/\s+/g, " ")}`,
    );
  });

  await step(page, "the agent's first message in the chat", async () => {
    const first = conversation.getByText("REALAPP-FIRST", { exact: false }).first();
    await first.waitFor({ timeout: STEP_MS });
    const inCard = await card.getByText("REALAPP-FIRST", { exact: false }).count();
    check("the agent's first message in the chat", inCard === 0, (await first.innerText()).replace(/\s+/g, " "));
  });

  await step(page, "sidebar without dots on the worker", async () => {
    await shot(page, "1-sidebar-while-job-runs", sidebar);
    const dots = await row(workerName).locator(".agent-row-thinking-dots").count();
    check("sidebar without dots on the worker", dots === 0, `${dots} dot rows on ${workerName}`);
  });

  await step(page, "hand-off card", async () => {
    const handOff = conversation.locator(".channel-hand-off").first();
    await handOff.waitFor({ timeout: STEP_MS });
    const rows = await handOff.locator(".channel-hand-off-job").count();
    check("two hand-offs of one turn share one card", rows === 2, `${rows} rows in the first card`);
    await shot(page, "2-hand-off-card", conversation);
    check("hand-off card", true, (await handOff.innerText()).replace(/\s+/g, " ").slice(0, 200));
  });

  await step(page, "no Assigned to marker for the pinged lead", async () => {
    const markers = await conversation.getByText(english("chat.marker.assignedTo"), { exact: true }).count();
    await shot(page, "4-no-assigned-to-marker", conversation);
    check("no Assigned to marker for the pinged lead", markers === 0, `${markers} markers`);
  });

  await step(page, "opened work line", async () => {
    await card.getByRole("button", { name: english("channel.work.expand"), exact: true }).click();
    const panel = card.locator(".channel-work-scroll");
    await panel.getByText("Comparing the table spacing with the brief").first().waitFor({ timeout: STEP_MS });
    const helpersText = (await panel.locator(".channel-work-helpers").first().innerText()).replace(/\s+/g, " ");
    if (!/3 helpers (· )?1 working/.test(helpersText)) throw new Error(`The helpers row reads "${helpersText}".`);
    await shot(page, "5-work-line-opened", conversation);
    check("opened work line", true, helpersText);
  });

  await writeFile(join(STATE, "release-job-a"), "1");

  await step(page, "note line", async () => {
    const note = conversation.locator(".channel-hand-off-note").first();
    await note.waitFor({ timeout: STEP_MS });
    await shot(page, "6-note-line", note);
    check("note line", true, (await note.innerText()).replace(/\s+/g, " "));
  });

  await step(page, "the request ends", async () => {
    await poll("all tasks to end", async () => {
      const current = await client.read(channel.id);
      return current.tasks.every((task) => !["queued", "running", "waiting"].includes(task.state)) ? true : null;
    });
    check("the request ends", true);
  });

  await step(page, "no helpers line in the chat", async () => {
    const lines = await conversation.getByText(/started \d+ helpers?/).count();
    check("no helpers line in the chat", lines === 0, `${lines} helpers lines`);
  });
  await shot(page, "7-final-chat", conversation);
}

let app: BenchApp | null = null;
let browser: Browser | null = null;
let authApi: { url: string; stop: () => Promise<void> } | null = null;
try {
  if (!existsSync(join(ROOT, "out", "main", "index.js")))
    throw new Error("No built app in out/. Run `bun run build` first, under heavy-run.");
  await rm(OUT, { recursive: true, force: true });
  await mkdir(HOME, { recursive: true });
  await mkdir(join(STATE, "codex-home"), { recursive: true });
  const fakeCodex = join(STATE, "codex");
  await writeFile(fakeCodex, FAKE_CODEX);
  await writeFile(join(STATE, "package.json"), '{ "type": "commonjs" }\n');
  await chmod(fakeCodex, 0o755);
  const environment = {
    HOME,
    XDG_CONFIG_HOME: join(HOME, ".config"),
    CODEX_HOME: join(STATE, "codex-home"),
    OPENBOT_CODEX_PATH: fakeCodex,
    OPENBOT_REAL_APP_STATE: STATE,
    OPENBOT_REAL_APP_WORKER: WORKER,
  };
  await seedDevelopmentState({
    homeDirectory: HOME,
    appDataRoot: resolveDevelopmentAppDataRoot(process.platform, environment, HOME),
    instanceId: INSTANCE_ID,
    agentModel: { provider: "codex", model: "gpt-5.5", reasoningEffort: "low" },
  });
  authApi = await ensureBenchAuthApi(ROOT, OUT, logger);
  app = await launchBenchApp({
    projectRoot: ROOT,
    instanceId: INSTANCE_ID,
    logger,
    environment: { ...environment, OPENBOT_AUTH_API_URL: authApi.url },
    logPath: join(OUT, "app.log"),
  });
  const connected = await connect(app);
  browser = connected.browser;
  const { page } = connected;
  page.on("pageerror", (error) => report.pageErrors.push(error.message));
  await signInBenchAccount(page, logger);
  await scenario(page);
  report.passed = report.checks.length > 0 && report.checks.every((item) => item.passed);
} catch (error) {
  report.error = error instanceof Error ? (error.stack ?? error.message) : String(error);
  logger.error(report.error);
} finally {
  await browser?.close().catch(() => undefined);
  await app?.stop().catch(() => undefined);
  await authApi?.stop().catch(() => undefined);
  await mkdir(OUT, { recursive: true });
  await writeFile(join(OUT, "fake-codex.jsonl"), `${fakeLog().join("\n")}\n`).catch(() => undefined);
  await rm(RUN, { recursive: true, force: true }).catch(() => undefined);
  await writeFile(join(OUT, "report.json"), `${JSON.stringify(report, null, 2)}\n`);
  process.stdout.write(`${report.passed ? "PASS" : "FAIL"}: pictures and report in ${OUT}\n`);
  if (!report.passed) process.exitCode = 1;
}
