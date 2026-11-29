import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { AgentSummary, ChannelMessage } from "@openbot/contracts/ipc";
import { Effect } from "effect";
import { ChannelImages } from "../../src/backend/channel-images";
import { ChannelMemoryReview } from "../../src/backend/channel-memory-review";
import { CHANNEL_MEMORY_REVIEW_TURN_PREFIX } from "../../src/backend/channel-memory-review-entries";
import { ChannelService } from "../../src/backend/channel-service";
import { runCauseEffect } from "../../src/backend/effect-boundary";
import { MailboxStore } from "../../src/backend/mailbox-store";
import { OpenBotDatabase } from "../../src/backend/openbot-database";
import { writeReport } from "../channel-e2e-support";

const PERSON = { id: "member-jacob", name: "Jacob" };
const SECRET = "sk-test-4f9a8b7c6d5e4f3a2b1c";
const THINKING = "SECRET THINKING that must stay out of the review";
const WAIT_MS = 10_000;

const agent = (id: string, name: string, title: string): AgentSummary => ({
  id,
  name,
  title,
  description: "",
  notifications: false,
  provider: "codex",
  model: "gpt-5.5",
  reasoningEffort: "medium",
  threadId: null,
  workspacePath: "/workspace",
  preview: "",
  updatedAt: null,
  avatarSeed: id,
  avatarHue: null,
  avatarUrl: null,
});
const leo = agent("agent-leo", "Leo", "Senior Engineer");
const donnie = agent("agent-donnie", "Donnie", "Junior Dev");
const agents = [leo, donnie];

interface ModelCall {
  lead: string;
  background: boolean;
  prompt: string;
}

const report: {
  firstReview?: { prompts: number; messagesInPrompt: number; changes: unknown };
  refused?: Record<string, boolean>;
  redaction?: { secretHidden: boolean; thinkingHidden: boolean };
  off?: { modelCallsWhileOff: number };
  cap?: { reviewEntriesBefore: number; added: number; memberSaveKept: boolean; count: number };
  idle?: { reviewed: boolean };
  cursorFile?: boolean;
  passed: boolean;
} = { passed: false };

async function until<T>(read: () => T | undefined | false, what: string): Promise<T> {
  const deadline = Date.now() + WAIT_MS;
  for (;;) {
    const value = read();
    if (value !== undefined && value !== false) return value;
    if (Date.now() > deadline) throw new Error(`Timed out: ${what}`);
    await new Promise((done) => setTimeout(done, 10));
  }
}

const directory = await mkdtemp(join(tmpdir(), "openbot-channel-memory-review-"));
const database = new OpenBotDatabase(directory);
let service: ChannelService | null = null;
const reviews: ChannelMemoryReview[] = [];
const mainCalls: ModelCall[] = [];
const idleCalls: ModelCall[] = [];
const answers: string[] = [];
let interval = 4;
let mainChannelId = "";
let idleChannelId = "";

try {
  await Effect.runPromise(database.initialize());
  const routeChanged = (channelId: string) => {
    if (channelId === idleChannelId) reviews[1]?.changed(channelId);
    else reviews[0]?.changed(channelId);
  };
  service = new ChannelService(
    database,
    new MailboxStore(directory, join(directory, "shared"), database),
    new ChannelImages(join(directory, "channel-images")),
    {
      agents: () => agents,
      generate: () => Effect.die(new Error("No routing runs in this test.")),
      schedule: () => {},
      interrupt: () => Effect.void,
      busy: () => false,
      changed: (channelId) => routeChanged(channelId),
      error: (error) => {
        throw error;
      },
    },
  );
  const channels = service;
  const fakeModel =
    (calls: ModelCall[]) =>
    (lead: AgentSummary, prompt: string, _fallbacks: readonly AgentSummary[] = [], background = false) =>
      Effect.sync(() => {
        calls.push({ lead: lead.id, background, prompt });
        return answers.shift() ?? '{"operations":[]}';
      });
  const reviewOptions = {
    database,
    channels,
    agents: () => agents,
    spare: () => true,
    redact: (text: string) => text.replaceAll(/sk-test-[A-Za-z0-9]+/gu, "[redacted]"),
    memoriesChanged: () => {},
    stopping: () => false,
    settleMs: 10,
  };
  reviews.push(
    new ChannelMemoryReview({
      ...reviewOptions,
      generate: fakeModel(mainCalls),
      interval: () => interval,
      idleMs: 600_000,
    }),
    new ChannelMemoryReview({ ...reviewOptions, generate: fakeModel(idleCalls), interval: () => 50, idleMs: 50 }),
  );

  const createChannel = async (name: string) => {
    const channelId = randomUUID();
    await runCauseEffect(
      channels.command(
        {
          type: "save",
          operationId: randomUUID(),
          channelId,
          draft: {
            name,
            title: "Fork work",
            instructions: "Keep answers short. Releases go out only when Jacob says so.",
            members: agents.map((item) => ({ agentId: item.id })),
            leadAgentId: leo.id,
          },
        },
        PERSON,
      ),
    );
    return channelId;
  };
  const personSays = (channelId: string, text: string) =>
    runCauseEffect(
      channels.command(
        {
          type: "send",
          operationId: randomUUID(),
          channelId,
          text,
          recipientAgentId: leo.id,
          replyToMessageId: null,
          attachmentDraftIds: [],
        },
        PERSON,
      ),
    );
  const agentSays = (channelId: string, author: AgentSummary, text: string, itemType?: string, id = randomUUID()) => {
    const message: ChannelMessage = {
      id,
      channelId,
      sequence: 0,
      author: { kind: "agent", id: author.id, name: author.name },
      taskId: null,
      superseded: false,
      message: {
        id,
        author: "assistant",
        text,
        status: "completed",
        createdAt: new Date().toISOString(),
        ...(itemType ? { itemType } : {}),
      },
    };
    channels.store.update(channels.store.get(channelId), { messages: [message] });
    routeChanged(channelId);
  };
  const memories = (channelId: string) => channels.listMemories(channelId);

  mainChannelId = await createChannel("OpenBot Fork");
  const manual = channels.createMemory({ channelId: mainChannelId, text: "Jacob decided: releases go in batches." });
  const oldMember = channels.memories.saveFromTool(
    mainChannelId,
    "Donnie: PR 7 fixes the false Not sent.",
    "turn-old",
    "cmd-old",
  );
  await new Promise((done) => setTimeout(done, 5));

  await personSays(mainChannelId, `Please keep a shared group memory. My test key is ${SECRET}.`);
  agentSays(mainChannelId, donnie, THINKING, "commentary", `rs_${randomUUID()}`);
  agentSays(mainChannelId, donnie, "I will build the channel memory review in our own file.");
  const inWindow = channels.memories.saveFromTool(
    mainChannelId,
    "Donnie: the send queue is in pending-send-store.",
    "turn-new",
    "cmd-new",
  );
  agentSays(mainChannelId, leo, "Donnie owns the channel memory review; I review the pull request.");
  assert.equal(mainCalls.length, 0, "A review ran before the channel had enough new messages.");

  answers.push(
    JSON.stringify({
      operations: [
        { type: "add", text: "Donnie: the send queue is in pending-send-store." },
        { type: "add", text: "Jacob wants every channel to keep a shared memory by itself." },
        { type: "update", memoryId: manual.id, text: "Jacob decided: release every day." },
        { type: "update", memoryId: inWindow.id, text: "Donnie: the send queue moved." },
        { type: "forget", memoryId: oldMember.id },
        { type: "update", memoryId: oldMember.id, text: "Donnie: PR 7 confirms each channel send with the host." },
      ],
    }),
  );
  await personSays(mainChannelId, "Leo reviews, Donnie builds, and nothing goes to main without my go.");
  const line = await until(
    () =>
      channels.store
        .messages(mainChannelId)
        .find((entry) => entry.author.kind === "coordinator" && entry.message.itemType === "memory-changes"),
    "the memory-changes line in the channel",
  );
  const firstCall = mainCalls[0];
  assert.ok(firstCall);
  assert.equal(mainCalls.length, 1);
  assert.equal(firstCall.lead, leo.id);
  assert.equal(firstCall.background, true);
  const promptMessages = JSON.parse(firstCall.prompt.split("<messages>\n")[1]?.split("\n</messages>")[0] ?? "[]");
  assert.equal(promptMessages.length, 4, "The review reads the four counted messages, not the thinking.");
  assert.ok(
    firstCall.prompt.includes("OpenBot Fork") && firstCall.prompt.includes("Releases go out only when Jacob says so."),
  );
  assert.ok(firstCall.prompt.includes('"name":"Donnie"') && firstCall.prompt.includes("Jacob (person)"));
  report.redaction = {
    secretHidden: !firstCall.prompt.includes(SECRET) && firstCall.prompt.includes("[redacted]"),
    thinkingHidden: !firstCall.prompt.includes(THINKING),
  };
  assert.deepEqual(report.redaction, { secretHidden: true, thinkingHidden: true });

  const after = memories(mainChannelId);
  const byId = new Map(after.map((memory) => [memory.id, memory]));
  const added = after.find((memory) => memory.text === "Jacob wants every channel to keep a shared memory by itself.");
  report.refused = {
    personEntryKept: byId.get(manual.id)?.text === manual.text,
    inWindowMemberEntryKept: byId.get(inWindow.id)?.text === inWindow.text,
    memberEntryNotForgotten: byId.has(oldMember.id),
    noDuplicate: after.filter((memory) => memory.text === inWindow.text).length === 1,
  };
  assert.deepEqual(Object.values(report.refused), [true, true, true, true]);
  assert.ok(added?.sourceTurnId?.startsWith(CHANNEL_MEMORY_REVIEW_TURN_PREFIX), "The review saved its new memory.");
  assert.equal(byId.get(oldMember.id)?.text, "Donnie: PR 7 confirms each channel send with the host.");
  const changes = line.message.memoryChanges?.map((change) => change.action);
  assert.deepEqual(changes, ["saved", "updated"]);
  report.firstReview = { prompts: mainCalls.length, messagesInPrompt: promptMessages.length, changes };

  interval = 0;
  for (let index = 0; index < 6; index += 1) await personSays(mainChannelId, `Off message ${index}`);
  report.off = { modelCallsWhileOff: mainCalls.length - 1 };
  assert.equal(report.off.modelCallsWhileOff, 0);
  interval = 4;

  const reviewEntries = () =>
    memories(mainChannelId).filter((memory) => memory.sourceTurnId?.startsWith(CHANNEL_MEMORY_REVIEW_TURN_PREFIX))
      .length;
  for (let index = 0; reviewEntries() < 20; index += 1)
    channels.memories.saveFromTool(
      mainChannelId,
      `Review fact ${index}.`,
      `${CHANNEL_MEMORY_REVIEW_TURN_PREFIX}seed`,
      `seed-${index}`,
    );
  for (let index = 0; channels.memories.count(mainChannelId) < 32; index += 1)
    channels.createMemory({ channelId: mainChannelId, text: `Person fact ${index}.` });
  const reviewEntriesBefore = reviewEntries();
  answers.push(JSON.stringify({ operations: [{ type: "add", text: "One more review fact." }] }));
  const callsBefore = mainCalls.length;
  await personSays(mainChannelId, "Capacity message.");
  await until(() => mainCalls.length > callsBefore, "the review with a full list");
  await until(() => !reviewsRunning(), "the review with a full list to end");
  const addedAtCap = memories(mainChannelId).filter((memory) => memory.text === "One more review fact.").length;
  const memberSave = channels.memories.saveFromTool(
    mainChannelId,
    "Donnie: member saves still work.",
    "turn-x",
    "cmd-x",
  );
  report.cap = {
    reviewEntriesBefore,
    added: addedAtCap,
    memberSaveKept: memories(mainChannelId).some((memory) => memory.id === memberSave.id),
    count: channels.memories.count(mainChannelId),
  };
  assert.equal(reviewEntriesBefore, 20);
  assert.equal(addedAtCap, 0, "The review added a memory over its limit.");
  assert.equal(report.cap.memberSaveKept, true, "A member's save failed because the review took the space.");
  assert.equal(report.cap.count, 32);

  const cursors = JSON.parse(readFileSync(join(directory, "channel-memory-review-cursors.json"), "utf8"));
  report.cursorFile = cursors.cursors.some((cursor: { channelId: string }) => cursor.channelId === mainChannelId);
  assert.equal(report.cursorFile, true);

  idleChannelId = await createChannel("Quiet channel");
  answers.push(JSON.stringify({ operations: [{ type: "add", text: "Jacob: the quiet channel is for tests." }] }));
  await personSays(idleChannelId, "First quiet message.");
  agentSays(idleChannelId, donnie, "Second quiet message.");
  await personSays(idleChannelId, "Third quiet message.");
  await until(
    () => memories(idleChannelId).some((memory) => memory.text === "Jacob: the quiet channel is for tests."),
    "the review after a quiet period",
  );
  report.idle = { reviewed: idleCalls.length === 1 };
  assert.equal(report.idle.reviewed, true);

  report.passed = true;
} finally {
  for (const review of reviews) await Effect.runPromise(review.dispose());
  if (service) await Effect.runPromise(service.stop());
  database.close();
  await rm(directory, { recursive: true, force: true });
  process.stdout.write(`${writeReport("channel-memory-review-e2e", report)}\n`);
}

function reviewsRunning(): boolean {
  return reviews.some((review) => review.busy());
}
