import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type {
  AgentSummary,
  ChannelMessage,
  ChannelPage,
  ChannelTask,
  ConversationSubagent,
} from "@openbot/contracts/ipc";
import { Effect } from "effect";
import { CHANNEL_ROUTING_OWNER_RULE, CHANNEL_SHARED_REQUEST_RULE } from "../../src/backend/channel-fork-guidance";
import { ChannelHistory } from "../../src/backend/channel-history";
import { ChannelImages } from "../../src/backend/channel-images";
import { ChannelService } from "../../src/backend/channel-service";
import { runCauseEffect } from "../../src/backend/effect-boundary";
import { MailboxStore } from "../../src/backend/mailbox-store";
import { OpenBotDatabase } from "../../src/backend/openbot-database";
import { channelConversationRows } from "../../src/renderer/src/features/channels/channel-conversation-rows";
import { channelProgressInCard, channelWorkCard } from "../../src/renderer/src/features/channels/channel-work-card";
import { writeReport } from "../channel-e2e-support";

const LEO = "agent-5e5a8226-7777-4e19-bd92-a3df58a5761a";
const MATTIA = "agent-3f8ab6a5-d927-4412-b425-820d5537a1e5";
const DONNIE = "agent-69998612-15cf-46f1-973c-54ba7998676b";
const NAMES = new Map([
  [LEO, "Leo"],
  [MATTIA, "Mattia"],
  [DONNIE, "Donnie"],
]);
const name = (id: string | null) => (id ? (NAMES.get(id) ?? "Agent") : "Agent");
const agent = (id: string, title: string): AgentSummary => ({
  id,
  name: name(id),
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
const agents = [agent(LEO, "Senior Engineer"), agent(MATTIA, "Designer"), agent(DONNIE, "Junior Dev")];

const LOCALFLOW = "17657b69-c58e-4b5b-86d7-116d6138f4eb";
const REQUEST =
  'I want to improve the UX of the product, sometimes launching it is a bit confusing since it doesnt say like "Loading the model" or whatever, it only shows when hovered in the task list. Id also like some general performance enhancement and a look for abny bug fixes we can do. ';
const LEO_TASK = "e6f434ad-1ae1-46bf-bf91-6a9715293990";
const MATTIA_TASK = "731cacbf-a0f0-4227-9d1f-b1b3b3a6ea58";
const DONNIE_TASK = "0910f670-79f3-4ce0-9a6c-c539028d9998";
const LEO_TURN = "fcac8902-6dda-4a2e-b28e-722d0c3d62d1";
const MATTIA_TURN = "0dcf7092-ccaa-4f24-8c9c-4234ae3396a2";

const helper = (title: string, status: ConversationSubagent["status"], startedAt: string): ConversationSubagent => ({
  id: `toolu-${title}`,
  title,
  agentType: "general-purpose",
  prompt: null,
  status,
  startedAt,
  endedAt: status === "running" ? null : startedAt,
  steps: [],
  error: null,
});

function localflowTask(id: string, owner: string, state: ChannelTask["state"]): ChannelTask {
  return {
    id,
    channelId: LOCALFLOW,
    parentTaskId: null,
    rootTaskId: id,
    ownerAgentId: owner,
    requestMessageId: "55c72aef-33d9-4d1b-b0fe-55693013a32e",
    instruction: REQUEST,
    attachmentDraftIds: [],
    expectedResult: "Complete the requested work and report the result.",
    sourceMessageIds: ["55c72aef-33d9-4d1b-b0fe-55693013a32e"],
    dependencies: [],
    resources: [],
    state,
    revision: 0,
    assignmentCount: 0,
    error: null,
  };
}

function entry(
  sequence: number,
  id: string,
  author: string,
  taskId: string,
  text: string,
  extra: Partial<ChannelMessage["message"]>,
): ChannelMessage {
  return {
    id,
    channelId: LOCALFLOW,
    sequence,
    author: { kind: "agent", id: author, name: name(author) },
    taskId,
    superseded: false,
    message: {
      id,
      author: "assistant",
      text,
      status: "completed",
      createdAt: `2026-11-29T21:${String(40 + sequence).padStart(2, "0")}:00.000Z`,
      ...extra,
    },
  };
}

const localflowMessages: ChannelMessage[] = [
  entry(
    9,
    `${MATTIA_TURN}:narration:0`,
    MATTIA,
    MATTIA_TASK,
    "I'll take the design side: making startup clearly show what's happening.",
    {
      turnId: MATTIA_TURN,
      itemType: "commentary",
    },
  ),
  entry(
    10,
    `${LEO_TURN}:narration:0`,
    LEO,
    LEO_TASK,
    "Understood: you want a clear loading state at launch, plus performance and bug fixes.",
    {
      turnId: LEO_TURN,
      itemType: "commentary",
    },
  ),
  entry(
    11,
    `${LEO_TURN}:subagents`,
    LEO,
    LEO_TASK,
    "- Review core dictation runtime\n- Review insert, overlay, autocomplete\n- Review jobs, settings, updater",
    {
      turnId: LEO_TURN,
      itemType: "subagents",
      subagents: [
        helper("Review core dictation runtime", "running", "2026-11-29T21:40:35.486Z"),
        helper("Review insert, overlay, autocomplete", "completed", "2026-11-29T21:40:42.751Z"),
        helper("Review jobs, settings, updater", "completed", "2026-11-29T21:40:50.859Z"),
      ],
    },
  ),
  entry(
    12,
    `${MATTIA_TURN}:narration:1`,
    MATTIA,
    MATTIA_TASK,
    "Setting up a test environment in the background while I write the changes.",
    {
      turnId: MATTIA_TURN,
      itemType: "commentary",
    },
  ),
];
const localflowPage = (
  tasks: ChannelTask[],
  messages = localflowMessages,
): Pick<ChannelPage, "messages" | "tasks"> => ({
  messages,
  tasks,
});
const running = [
  localflowTask(MATTIA_TASK, MATTIA, "running"),
  localflowTask(LEO_TASK, LEO, "running"),
  localflowTask(DONNIE_TASK, DONNIE, "running"),
];

const report: {
  packet?: { withPeers: boolean; alone: boolean };
  routingPrompt?: { ownerRule: boolean; prompts: number };
  helpers?: {
    inChatWhileRunning: number;
    inCard: unknown;
    lineAfterEnd: string | null;
    eventAfterEnd: unknown;
  };
  progress?: { hiddenWhileRunning: string[]; shownAfterQuietEnd: boolean; hiddenAfterAnswer: boolean };
  passed: boolean;
} = { passed: false };

const directory = await mkdtemp(join(tmpdir(), "openbot-channel-group-polish-"));
const database = new OpenBotDatabase(directory);
let service: ChannelService | null = null;
const prompts: string[] = [];

try {
  await Effect.runPromise(database.initialize());
  service = new ChannelService(
    database,
    new MailboxStore(directory, join(directory, "shared"), database),
    new ChannelImages(join(directory, "channel-images")),
    {
      agents: () => agents,
      generate: (_lead, prompt) =>
        Effect.sync(() => {
          prompts.push(prompt);
          return "{}";
        }),
      schedule: () => {},
      interrupt: () => Effect.void,
      busy: () => false,
      changed: () => {},
      error: (error) => {
        throw error;
      },
    },
  );
  const channels = service;
  const channelId = randomUUID();
  const person = { id: "member-jacob", name: "Jacob" };
  await runCauseEffect(
    channels.command(
      {
        type: "save",
        operationId: randomUUID(),
        channelId,
        draft: {
          name: "Localflow",
          title: "",
          instructions: "This channel focuses on the LocalFlow project.",
          members: agents.map((item) => ({ agentId: item.id })),
          leadAgentId: LEO,
        },
      },
      person,
    ),
  );
  await runCauseEffect(
    channels.command(
      {
        type: "send",
        operationId: randomUUID(),
        channelId,
        text: REQUEST,
        recipientAgentId: null,
        replyToMessageId: null,
        attachmentDraftIds: [],
      },
      person,
    ),
  );
  const deadline = Date.now() + 10_000;
  while (prompts.length === 0 && Date.now() < deadline) await new Promise((done) => setTimeout(done, 20));
  report.routingPrompt = {
    ownerRule: prompts[0]?.includes(CHANNEL_ROUTING_OWNER_RULE) === true,
    prompts: prompts.length,
  };
  assert.equal(report.routingPrompt.ownerRule, true, "The lead's routing prompt carries the owner rule.");

  const task = channels.store.tasks(channelId).find((item) => item.parentTaskId === null);
  assert.ok(task);
  const history = new ChannelHistory(channels.store, channels.hooks.generate, channels.memories);
  const leo = agents[0];
  const mattia = agents[1];
  assert.ok(leo && mattia);
  const shared = await runCauseEffect(
    history.prepare({ ...task, ownerAgentId: MATTIA }, mattia, leo, null, ["Leo", "Donnie"]),
  );
  const alone = await runCauseEffect(history.prepare({ ...task, ownerAgentId: MATTIA }, mattia, leo, null, []));
  report.packet = {
    withPeers: shared.text.includes(CHANNEL_SHARED_REQUEST_RULE),
    alone: alone.text.includes(CHANNEL_SHARED_REQUEST_RULE),
  };
  assert.deepEqual(report.packet, { withPeers: true, alone: false });

  const rowsWhileRunning = channelConversationRows(localflowMessages, running, (text) => text);
  const card = channelWorkCard(localflowPage(running), name, Date.parse("2026-11-29T21:52:00.000Z"));
  const leoJob = card.groups.flatMap((group) => group.agents).find((item) => item.agentId === LEO)?.jobs[0];
  const ended = running.map((item) => (item.id === LEO_TASK ? { ...item, state: "completed" as const } : item));
  const rowsAfterEnd = channelConversationRows(localflowMessages, ended, (text) => text);
  report.helpers = {
    inChatWhileRunning: rowsWhileRunning.filter((row) => row.id === `${LEO_TURN}:subagents`).length,
    inCard: leoJob?.helpers,
    lineAfterEnd: rowsAfterEnd.find((row) => row.id === `${LEO_TURN}:subagents`)?.body ?? null,
    eventAfterEnd: rowsAfterEnd.find((row) => row.id === `${LEO_TURN}:subagents`)?.helpersEvent,
  };
  assert.equal(
    report.helpers.inChatWhileRunning,
    0,
    "Helpers of a busy agent show in its card row, not as a chat list.",
  );
  assert.deepEqual(leoJob?.helpers, {
    count: 3,
    running: 1,
    current: "Review core dictation runtime",
    titles: ["Review core dictation runtime", "Review insert, overlay, autocomplete", "Review jobs, settings, updater"],
  });
  assert.equal(report.helpers.lineAfterEnd, "Leo started 3 helpers");
  assert.deepEqual(
    report.helpers.eventAfterEnd,
    {
      agentName: "Leo",
      helpers: [
        { id: "toolu-Review core dictation runtime", title: "Review core dictation runtime", state: "running" },
        {
          id: "toolu-Review insert, overlay, autocomplete",
          title: "Review insert, overlay, autocomplete",
          state: "completed",
        },
        { id: "toolu-Review jobs, settings, updater", title: "Review jobs, settings, updater", state: "completed" },
      ],
    },
    "The ended job's helpers become an event line that opens their titles and states.",
  );
  assert.equal(
    rowsAfterEnd.find((row) => row.id === `${LEO_TURN}:subagents`)?.subagents,
    undefined,
    "The labelled line carries no bare list.",
  );

  const hiddenWhileRunning = channelProgressInCard(localflowPage(running));
  const mattiaQuiet = channelProgressInCard(
    localflowPage(running.map((item) => (item.id === MATTIA_TASK ? { ...item, state: "completed" as const } : item))),
  );
  const answer = entry(
    26,
    `${MATTIA_TURN}:assistant`,
    MATTIA,
    MATTIA_TASK,
    "Waiting for the full test runs before anything else.",
    {
      turnId: MATTIA_TURN,
      itemType: "agentMessage",
    },
  );
  const mattiaAnswered = channelProgressInCard(
    localflowPage(
      running.map((item) => (item.id === MATTIA_TASK ? { ...item, state: "completed" as const } : item)),
      [...localflowMessages, answer],
    ),
  );
  report.progress = {
    hiddenWhileRunning: [...hiddenWhileRunning].sort(),
    shownAfterQuietEnd: !mattiaQuiet.has(`${MATTIA_TURN}:narration:1`),
    hiddenAfterAnswer: mattiaAnswered.has(`${MATTIA_TURN}:narration:1`),
  };
  assert.deepEqual(
    report.progress.hiddenWhileRunning,
    [`${MATTIA_TURN}:narration:0`, `${MATTIA_TURN}:narration:1`, `${LEO_TURN}:narration:0`].sort(),
  );
  assert.equal(report.progress.shownAfterQuietEnd, true, "A turn that ends with no answer shows its last note.");
  assert.equal(report.progress.hiddenAfterAnswer, true);
  report.passed = true;
} finally {
  if (service) await Effect.runPromise(service.stop());
  database.close();
  await rm(directory, { recursive: true, force: true });
  process.stdout.write(`${writeReport("channel-group-polish-e2e", report)}\n`);
}
