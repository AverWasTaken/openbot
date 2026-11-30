import assert from "node:assert/strict";
import type { ChannelMessage, ChannelPage, ChannelTask } from "@openbot/contracts/ipc";
import type {
  ChannelWorkCardModel,
  ChannelWorkWaitReason,
} from "@openbot/ui/features/channels/channel-work-card-model";
import {
  channelConversationRows,
  channelWorkers,
} from "../../src/renderer/src/features/channels/channel-conversation-rows";
import {
  channelJobTitle,
  channelProgressInCard,
  channelWorkCard,
} from "../../src/renderer/src/features/channels/channel-work-card";
import { writeReport } from "../channel-e2e-support";

const CHANNEL = "55d378f0-2810-43d6-9933-9f3d2a12ee79";
const LEO = "agent-5e5a8226-7777-4e19-bd92-a3df58a5761a";
const MATTIA = "agent-3f8ab6a5-d927-4412-b425-820d5537a1e5";
const DONNIE = "agent-69998612-15cf-46f1-973c-54ba7998676b";
const NAMES = new Map([
  [LEO, "Leo"],
  [MATTIA, "Mattia"],
  [DONNIE, "Donnie"],
]);
const name = (id: string | null) => (id ? (NAMES.get(id) ?? "Agent") : "Agent");
const TURN = "88eafe30-d186-492e-8e04-b4a96b97434f";

const memoryHandOff =
  'Hey Donnie, new fork feature from Jacob: a shared "Group Chat Memory" that every channel has by itself. Channel memories and the shared packet exist already; what is missing is that nothing saves them automatically, because the background memory review skips channel turns. Build a background review for channels that keeps the channel memories current.';
const dotsHandOff =
  "Hey Donnie, Jacob wants the direct-chat bug fixed now, so this goes before the group memory work: while a sub-task runs in a channel, the agent still shows typing dots on its sidebar entry (he sees it in the Unassigned section).";
const note =
  'One addition before you build: I added a section at the end of brief 004 on the overlap with the channel setting "Keep memories in this channel".';

function task(
  id: string,
  owner: string,
  state: ChannelTask["state"],
  instruction: string,
  requestMessageId: string,
  parentTaskId: string | null = null,
  extra: Partial<ChannelTask> = {},
): ChannelTask {
  return {
    id,
    channelId: CHANNEL,
    parentTaskId,
    rootTaskId: parentTaskId ?? id,
    ownerAgentId: owner,
    requestMessageId,
    instruction,
    attachmentDraftIds: [],
    expectedResult: "Complete the requested work and report the result.",
    sourceMessageIds: [requestMessageId],
    dependencies: [],
    resources: [],
    state,
    revision: 0,
    assignmentCount: 0,
    error: null,
    ...extra,
  };
}

function message(
  sequence: number,
  id: string,
  author: string,
  taskId: string,
  text: string,
  createdAt: string,
  extra: Partial<ChannelMessage["message"]> = {},
): ChannelMessage {
  return {
    id,
    channelId: CHANNEL,
    sequence,
    author: { kind: "agent", id: author, name: name(author) },
    taskId,
    superseded: false,
    message: { id, author: "assistant", text, createdAt, status: "completed", ...extra },
  };
}

const tasks: ChannelTask[] = [
  task("5be412f5-97ec-43fc-b66d-c068bc8a36cb", LEO, "waiting", "Group chat memory request", "9e5b3fd4", null, {
    dependencies: ["81dd6d8f-6e5e-4d0e-82fc-01b98b86618f"],
  }),
  task(
    "81dd6d8f-6e5e-4d0e-82fc-01b98b86618f",
    DONNIE,
    "running",
    memoryHandOff,
    "9e5b3fd4-6134-4f39-b829-431d742f8367",
    "5be412f5-97ec-43fc-b66d-c068bc8a36cb",
  ),
  task("3b7cd272-804a-471f-9806-cebb58615c93", LEO, "waiting", "Toggle overlap request", "271cbb2e", null),
  task(
    "f5fe7667-b792-49fe-97d3-c79aa344e025",
    DONNIE,
    "queued",
    note,
    "channel-reply-66470501-712d-49e2-9a4e-078ba43a87f9",
    "3b7cd272-804a-471f-9806-cebb58615c93",
  ),
  task("dce72c2a-56ba-41e0-bd9e-bbaf88062fe8", LEO, "waiting", "Typing dots request", "82385235", null),
  task(
    "9d67882c-70ae-4a8b-a051-36cb2e20857d",
    DONNIE,
    "queued",
    dotsHandOff,
    "82385235-7c15-4426-9630-ff52939bae98",
    "dce72c2a-56ba-41e0-bd9e-bbaf88062fe8",
  ),
];

const messages: ChannelMessage[] = [
  message(
    561,
    "d9bd9916-4474-4a0b-8cb9-3888f778d31f",
    LEO,
    tasks[0]?.id ?? "",
    `Donnie: ${memoryHandOff}`,
    "2026-11-29T08:29:45.128Z",
    {
      author: "system",
    },
  ),
  message(
    562,
    `${TURN}:narration:0`,
    DONNIE,
    tasks[1]?.id ?? "",
    "Reading brief 004 first.",
    "2026-11-29T08:29:50.000Z",
    {
      turnId: TURN,
      itemType: "commentary",
    },
  ),
  message(
    565,
    `${TURN}:narration:1`,
    DONNIE,
    tasks[1]?.id ?? "",
    "Brief read. Setting up a fresh branch from dev and reading the existing agent review and channel summary code.",
    "2026-11-29T08:29:54.678Z",
    { turnId: TURN, itemType: "commentary" },
  ),
  message(
    566,
    "channel-reply-66470501-712d-49e2-9a4e-078ba43a87f9",
    LEO,
    tasks[2]?.id ?? "",
    note,
    "2026-11-29T08:30:37.789Z",
    {
      replyToMessageId: `${TURN}:narration:0`,
    },
  ),
  message(
    570,
    "2d4f5647-43a1-45f2-b9d7-336d6aea4a41",
    LEO,
    tasks[4]?.id ?? "",
    `Donnie: ${dotsHandOff}`,
    "2026-11-29T08:31:39.939Z",
    {
      author: "system",
    },
  ),
  message(
    576,
    `${TURN}:plan`,
    DONNIE,
    tasks[1]?.id ?? "",
    "- [x] Channel memory review: core file + hooks\n- [ ] Channel memory review: e2e, changelog, docs, PR",
    "2026-11-29T08:33:14.935Z",
    {
      turnId: TURN,
      itemType: "plan",
      plan: {
        explanation: null,
        steps: [
          { id: "0", text: "Channel memory review: core file + hooks", status: "completed" },
          { id: "1", text: "Channel memory review: e2e, changelog, docs, PR", status: "inProgress" },
        ],
      },
    },
  ),
  message(
    578,
    `${TURN}:narration:2`,
    DONNIE,
    tasks[1]?.id ?? "",
    "Writing the core file now.",
    "2026-11-29T08:33:23.048Z",
    {
      turnId: TURN,
      itemType: "commentary",
    },
  ),
];
const page = (override: Partial<ChannelPage> = {}): ChannelPage => ({
  channel: {
    id: CHANNEL,
    name: "OpenBot Fork",
    title: "",
    instructions: "",
    members: [LEO, MATTIA, DONNIE].map((agentId) => ({ agentId })),
    leadAgentId: LEO,
    archived: false,
    revision: 1,
    createdAt: "2026-11-29T06:00:00.000Z",
  },
  messages,
  tasks,
  olderCursor: null,
  throughSequence: 578,
  ...override,
});
const NOW = Date.parse("2026-11-29T08:34:00.000Z");
const report: {
  threeRowCase?: ChannelWorkCardModel;
  titles?: Partial<Record<"firstLine" | "longFirstLine" | "mention", string>>;
  progressLines?: Partial<Record<"running" | "endedWithoutAnswer" | "endedWithAnswer", string[]>>;
  chatTags?: Partial<Record<"result" | "leadMessage", string | null>>;
  directWork?: { by: string | null; agents: string[] }[];
  workingLine?: string[];
  endedStates?: { title: string; state: string; reason: string | null; minutes: number | null }[];
  frozenNextDay?: (number | null)[];
  stopped?: {
    by: string | null;
    agent: string | undefined;
    state: string | undefined;
    resumable: boolean;
    reason: string | null;
  };
  stepRows?: { whileRunning: number; afterQuietEnd: number; failed: number; afterRead: number };
  firstMessage?: { kind: string | null; body: string | null };
  waitElsewhere?: ChannelWorkWaitReason | undefined;
  passed: boolean;
} = { passed: false };

try {
  const card = channelWorkCard(page(), name, NOW);
  report.threeRowCase = card;
  assert.equal(card.groups.length, 1, "One group for the one agent who handed the work off.");
  const group = card.groups[0];
  assert.deepEqual(
    {
      by: group?.handedOffBy?.name,
      working: group?.working,
      waiting: group?.waiting,
      done: group?.done,
      total: group?.total,
    },
    { by: "Leo", working: 1, waiting: 1, done: 0, total: 2 },
    "The note is not counted as a job.",
  );
  const donnie = group?.agents[0];
  assert.equal(group?.agents.length, 1, "Donnie's name shows once.");
  const running = donnie?.jobs[0];
  assert.deepEqual(
    {
      title: running?.title,
      state: running?.state,
      status: running?.status,
      minutes: running?.minutes,
      progress: running?.progress,
    },
    {
      title: "New fork feature from Jacob",
      state: "working",
      status: "Writing the core file now.",
      minutes: 4,
      progress: { done: 1, total: 2 },
    },
  );
  assert.equal(running?.notes.length, 1);
  assert.equal(running?.notes[0]?.from, "Leo");
  assert.ok(running?.notes[0]?.text.startsWith("One addition before you build"));
  assert.equal(running?.notes[0]?.read, false);
  assert.deepEqual(
    donnie?.waiting.map((job) => ({ title: job.title, reason: job.waitReason })),
    [
      {
        title: "Jacob wants the direct-chat bug fixed now",
        reason: { kind: "after-job", title: "New fork feature from Jacob" },
      },
    ],
  );

  report.titles = {
    firstLine: channelJobTitle(
      "Ping marker and real status line\nHey Donnie, two small display changes from Mattia's designs.",
    ),
    longFirstLine: channelJobTitle(dotsHandOff),
    mention: channelJobTitle(
      "@[Leo](agent:agent-5e5a8226-7777-4e19-bd92-a3df58a5761a) Please review what Mattia has mocked up for Donnie later on",
    ),
  };
  assert.deepEqual(report.titles, {
    firstLine: "Ping marker and real status line",
    longFirstLine: "Jacob wants the direct-chat bug fixed now",
    mention: "Please review what Mattia has mocked up for Donnie later on",
  });

  const hiddenWhileRunning = channelProgressInCard(page());
  const finishedQuietly = channelProgressInCard(
    page({ tasks: tasks.map((item) => (item.id === tasks[1]?.id ? { ...item, state: "completed" as const } : item)) }),
  );
  const result = message(
    605,
    "channel-result-memory",
    DONNIE,
    tasks[1]?.id ?? "",
    "PR #11 is open against dev.",
    "2026-11-29T08:40:00.000Z",
  );
  const finishedWithResult = channelProgressInCard(
    page({
      messages: [...messages, result],
      tasks: tasks.map((item) => (item.id === tasks[1]?.id ? { ...item, state: "completed" as const } : item)),
    }),
  );
  report.progressLines = {
    running: [...hiddenWhileRunning],
    endedWithoutAnswer: [...finishedQuietly],
    endedWithAnswer: [...finishedWithResult],
  };
  assert.deepEqual(
    [...hiddenWhileRunning].sort(),
    [1, 2].map((n) => `${TURN}:narration:${n}`).sort(),
    "The first message of the job is not a progress line; the later lines are.",
  );
  assert.equal(
    finishedQuietly.has(`${TURN}:narration:2`),
    false,
    "The last line of a job without an answer shows in the chat.",
  );
  assert.equal(finishedQuietly.has(`${TURN}:narration:1`), true);
  assert.equal(finishedWithResult.has(`${TURN}:narration:2`), true);

  const rows = channelConversationRows([...messages, result], tasks, (text) => text);
  const tagged = rows.find((row) => row.id === "channel-result-memory");
  const handOffRow = rows.find((row) => row.id === "d9bd9916-4474-4a0b-8cb9-3888f778d31f");
  report.chatTags = { result: tagged?.jobTitle ?? null, leadMessage: handOffRow?.jobTitle ?? null };
  const opener = rows.find((row) => row.id === `${TURN}:narration:0`);
  report.firstMessage = { kind: opener?.kind ?? null, body: opener?.body ?? null };
  assert.deepEqual(
    report.firstMessage,
    { kind: "text", body: "Reading brief 004 first." },
    "The first message of a job shows in the chat as written.",
  );
  assert.deepEqual(report.chatTags, { result: "New fork feature from Jacob", leadMessage: null });

  const direct = task("direct-mattia", MATTIA, "running", "Can you check the mockup?", "person-message");
  const withDirect = page({ tasks: [...tasks, direct] });
  const directCard = channelWorkCard(withDirect, name, NOW);
  report.directWork = directCard.groups.map((item) => ({
    by: item.handedOffBy?.name ?? null,
    agents: item.agents.map((agent) => agent.name),
  }));
  assert.deepEqual(report.directWork, [
    { by: "Leo", agents: ["Donnie"] },
    { by: null, agents: ["Mattia"] },
  ]);
  report.workingLine = channelWorkers(withDirect, [], "Agent", new Set()).map((worker) => worker.id);
  assert.deepEqual(
    report.workingLine,
    [],
    "Every busy agent is in the card, so no separate working line repeats them.",
  );

  const ended = channelWorkCard(
    page({
      tasks: tasks.map((item) =>
        item.id === tasks[1]?.id
          ? { ...item, state: "completed" as const }
          : item.id === tasks[5]?.id
            ? { ...item, state: "failed" as const, error: "The archive is offline." }
            : item,
      ),
    }),
    name,
    NOW,
  );
  const jobs = ended.groups[0]?.agents[0]?.jobs ?? [];
  report.endedStates = jobs.map((job) => ({
    title: job.title,
    state: job.state,
    reason: job.reason ?? null,
    minutes: job.minutes ?? null,
  }));
  assert.deepEqual(report.endedStates, [
    { title: "New fork feature from Jacob", state: "done", reason: null, minutes: 3 },
    {
      title: "Jacob wants the direct-chat bug fixed now",
      state: "failed",
      reason: "The archive is offline.",
      minutes: null,
    },
  ]);
  const nextDay = channelWorkCard(
    page({
      tasks: tasks.map((item) =>
        item.id === tasks[1]?.id
          ? { ...item, state: "completed" as const }
          : item.id === tasks[5]?.id
            ? { ...item, state: "failed" as const, error: "The archive is offline." }
            : item,
      ),
    }),
    name,
    NOW + 24 * 60 * 60_000,
  );
  report.frozenNextDay = (nextDay.groups[0]?.agents[0]?.jobs ?? []).map((job) => job.minutes ?? null);
  assert.deepEqual(report.frozenNextDay, [3, null], "A finished job keeps its duration; it does not count on.");

  const dotsJob = tasks[5];
  assert.ok(dotsJob);
  const stoppedTask: ChannelTask = { ...dotsJob, state: "paused", error: "Stopped by the user." };
  const stoppedCard = channelWorkCard(
    page({ tasks: tasks.map((item) => (item.id === stoppedTask.id ? stoppedTask : item)) }),
    name,
    NOW,
    [{ task: stoppedTask, reason: "Stopped by the user." }],
  );
  const stoppedJob = stoppedCard.groups
    .flatMap((group) => group.agents.flatMap((agent) => agent.jobs.map((job) => ({ group, agent, job }))))
    .find(({ job }) => job.taskId === stoppedTask.id);
  report.stopped = {
    by: stoppedJob?.group.handedOffBy?.name ?? null,
    agent: stoppedJob?.agent.name,
    state: stoppedJob?.job.state,
    resumable: stoppedJob?.job.resumable === true,
    reason: stoppedJob?.job.reason ?? null,
  };
  assert.deepEqual(report.stopped, {
    by: "Leo",
    agent: "Donnie",
    state: "stopped",
    resumable: true,
    reason: "Stopped by the user.",
  });
  assert.equal(stoppedCard.groups[0]?.stopped, 1);

  const job = tasks[1];
  const stepRows = (state: ChannelTask["state"], read = false) =>
    channelConversationRows(
      messages,
      tasks.map((item) => {
        if (item.id === job?.id) return { ...item, state };
        return read && item.id === job?.parentTaskId ? { ...item, seenDependencies: [job?.id ?? ""] } : item;
      }),
      (text) => text,
    ).filter((row) => row.kind === "thinking" && row.turnId === TURN).length;
  report.stepRows = {
    whileRunning: stepRows("running"),
    afterQuietEnd: stepRows("completed"),
    failed: stepRows("failed"),
    afterRead: stepRows("completed", true),
  };
  assert.deepEqual(
    report.stepRows,
    { whileRunning: 0, afterQuietEnd: 0, failed: 0, afterRead: 1 },
    "A job that the card lists has no steps row; it shows after the job leaves the card.",
  );
  const seen = channelWorkCard(
    page({
      tasks: tasks.map((item) =>
        item.id === tasks[0]?.id
          ? { ...item, seenDependencies: [tasks[1]?.id ?? ""] }
          : item.id === tasks[1]?.id
            ? { ...item, state: "completed" as const }
            : item,
      ),
    }),
    name,
    NOW,
  );
  assert.equal(
    seen.groups[0]?.agents[0]?.jobs.some((job) => job.taskId === tasks[1]?.id),
    false,
    "A finished job folds away once its parent read it.",
  );

  const elsewhere = channelWorkCard(
    page({
      tasks: tasks.filter((item) => item.id !== tasks[1]?.id && item.id !== tasks[3]?.id),
      waits: [
        {
          taskId: tasks[5]?.id ?? "",
          agentId: DONNIE,
          reason: "agent-busy",
          channelId: "other",
          channelName: "Frost",
        },
      ],
    }),
    name,
    NOW,
  );
  report.waitElsewhere = elsewhere.groups[0]?.agents[0]?.waiting[0]?.waitReason;
  assert.deepEqual(report.waitElsewhere, { kind: "other-channel", channel: "Frost" });
  report.passed = true;
} finally {
  process.stdout.write(`${writeReport("channel-work-card-e2e", report)}\n`);
}
