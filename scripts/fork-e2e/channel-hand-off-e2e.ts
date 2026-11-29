import assert from "node:assert/strict";
import type { ChannelMessage, ChannelTask } from "@openbot/contracts/ipc";
import type { ChannelHandOffModel } from "@openbot/ui/features/channels/channel-hand-off-model";
import { channelConversationRows } from "../../src/renderer/src/features/channels/channel-conversation-rows";
import { channelHandOffs } from "../../src/renderer/src/features/channels/channel-hand-off";
import { channelWorkCard } from "../../src/renderer/src/features/channels/channel-work-card";
import { writeReport } from "../channel-e2e-support";

const CHANNEL = "55d378f0-2810-43d6-9933-9f3d2a12ee79";
const LEO = "agent-5e5a8226-7777-4e19-bd92-a3df58a5761a";
const MATTIA = "agent-3f8ab6a5-d927-4412-b425-820d5537a1e5";
const DONNIE = "agent-69998612-15cf-46f1-973c-54ba7998676b";
const JACOB = "f9dd76ff-d311-41a5-bc8a-7b6e80e6c17e";
const NAMES = new Map([
  [LEO, "Leo"],
  [MATTIA, "Mattia"],
  [DONNIE, "Donnie"],
  [JACOB, "Team member"],
]);
const name = (id: string) => NAMES.get(id) ?? id;

const pingInstruction =
  'Ping marker and real status line\nHey Donnie, two small display changes from Mattia\'s designs, in one pull request. First: hide "Assigned to X" in a channel when Jacob pinged exactly that agent, and keep it when the lead chose who works on it. Second: a channel\'s working line shows the agent\'s real newest status and what it works on, not the random phrase like "Connecting the dots…". Build brief with the rules and limits: /home/ayvyr/OpenBot/Shared/openbot-fork/briefs/007-build-ping-marker-and-real-status.md. Renderer only, our own files with short hooks, tests through GitHub and not on hp. Pull request against dev, do not merge, never push to main.';
const cardInstruction =
  'Channel work card\nHey Donnie, the larger one, after the ping marker and status line job: one work card above a channel\'s composer in place of "Waiting for sub-tasks".';
const designInstruction =
  "Design check of the work card\nHey Mattia, Donnie built your work card (PR #15) and the ping marker plus real status line (PR #14), and for the first time there is a real rendering to look at.";
const memoryInstruction =
  'Hey Donnie, new fork feature from Jacob: a shared "Group Chat Memory" that every channel has by itself. Build a background review for channels that keeps the channel memories current.';
const noteText =
  'One addition before you build: I added a section at the end of brief 004 on the overlap with the channel setting "Keep memories in this channel".';

function task(
  id: string,
  owner: string,
  state: ChannelTask["state"],
  instruction: string,
  requestMessageId: string,
  parentTaskId: string | null,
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
    expectedResult: "",
    sourceMessageIds: [requestMessageId],
    dependencies: [],
    resources: [],
    state,
    revision: 0,
    assignmentCount: 0,
    error: null,
  };
}

function message(
  sequence: number,
  id: string,
  authorId: string,
  taskId: string | null,
  text: string,
  createdAt: string,
  extra: Partial<ChannelMessage["message"]> = {},
): ChannelMessage {
  const person = authorId === JACOB;
  return {
    id,
    channelId: CHANNEL,
    sequence,
    author: { kind: person ? "member" : "agent", id: authorId, name: name(authorId) },
    taskId,
    superseded: false,
    message: { id, author: person ? "user" : "system", text, createdAt, status: "completed", ...extra },
  };
}

const ROOT = "9ea6258d-c533-4ad7-8b1e-fab3e92c70d9";
const JACOB_REQUEST = "70dde7c8-2452-45c5-b210-7f113a7607b6";
const baseTasks: ChannelTask[] = [
  task(ROOT, LEO, "waiting", "And also did we improve the look", JACOB_REQUEST, null),
  task("9f54e326-fd71-4952-b72e-adbad80bba13", DONNIE, "running", pingInstruction, JACOB_REQUEST, ROOT),
  task("6923d835-acc1-441d-9a0a-eced7fda76e2", DONNIE, "queued", cardInstruction, JACOB_REQUEST, ROOT),
  task("design-check", MATTIA, "running", designInstruction, JACOB_REQUEST, ROOT),
  task("5be412f5-97ec-43fc-b66d-c068bc8a36cb", LEO, "waiting", "Group chat memory request", "9e5b3fd4", null),
  task(
    "81dd6d8f-6e5e-4d0e-82fc-01b98b86618f",
    DONNIE,
    "completed",
    memoryInstruction,
    "9e5b3fd4",
    "5be412f5-97ec-43fc-b66d-c068bc8a36cb",
  ),
  task("3b7cd272-804a-471f-9806-cebb58615c93", LEO, "waiting", "Toggle overlap request", "271cbb2e", null),
  task(
    "f5fe7667-b792-49fe-97d3-c79aa344e025",
    DONNIE,
    "queued",
    noteText,
    "channel-reply-66470501-712d-49e2-9a4e-078ba43a87f9",
    "3b7cd272-804a-471f-9806-cebb58615c93",
  ),
];

const messages: ChannelMessage[] = [
  message(
    561,
    "d9bd9916-4474-4a0b-8cb9-3888f778d31f",
    LEO,
    "5be412f5-97ec-43fc-b66d-c068bc8a36cb",
    `Donnie: ${memoryInstruction}`,
    "2026-11-29T08:29:45.128Z",
    {
      replyToMessageId: "9e5b3fd4",
    },
  ),
  message(
    562,
    "88eafe30-d186-492e-8e04-b4a96b97434f:narration:0",
    DONNIE,
    "81dd6d8f-6e5e-4d0e-82fc-01b98b86618f",
    "Reading brief 004 first.",
    "2026-11-29T08:29:50.000Z",
    {
      author: "assistant",
      itemType: "commentary",
    },
  ),
  message(
    566,
    "channel-reply-66470501-712d-49e2-9a4e-078ba43a87f9",
    LEO,
    "3b7cd272-804a-471f-9806-cebb58615c93",
    noteText,
    "2026-11-29T08:30:37.789Z",
    {
      author: "assistant",
      replyToMessageId: "88eafe30-d186-492e-8e04-b4a96b97434f:narration:0",
    },
  ),
  message(
    605,
    "channel-result-memory",
    DONNIE,
    "81dd6d8f-6e5e-4d0e-82fc-01b98b86618f",
    "PR #11 is open against dev.",
    "2026-11-29T08:47:45.000Z",
    {
      author: "assistant",
    },
  ),
  message(
    625,
    JACOB_REQUEST,
    JACOB,
    ROOT,
    "And also did we improve the look of what I was askng Mattia about and t he ping issues",
    "2026-11-29T21:20:00.000Z",
    {
      replyToMessageId: null,
    },
  ),
  message(
    626,
    "lead-chose-marker",
    LEO,
    "9f54e326-fd71-4952-b72e-adbad80bba13",
    "Assigned to Donnie.",
    "2026-11-29T21:20:05.000Z",
    {
      itemType: `channel-routing-event:assigned:${DONNIE}`,
    },
  ),
  message(
    627,
    "da550c36-c2df-4499-8863-c960ef8114d0",
    LEO,
    ROOT,
    `Donnie: ${pingInstruction}`,
    "2026-11-29T21:20:21.252Z",
    {
      replyToMessageId: JACOB_REQUEST,
    },
  ),
  message(
    628,
    "ed4efd21-908b-43f8-bb93-a0577d4a4ed2",
    LEO,
    ROOT,
    `Donnie: ${cardInstruction}`,
    "2026-11-29T21:20:40.000Z",
    {
      replyToMessageId: JACOB_REQUEST,
    },
  ),
  message(
    629,
    "leo-answer",
    LEO,
    ROOT,
    "Not yet. Those were designed by Mattia and reviewed by me.",
    "2026-11-29T21:21:00.000Z",
    {
      author: "assistant",
    },
  ),
  message(
    681,
    "259e53dd-a1ef-4710-a340-6dbedcc37e80",
    LEO,
    ROOT,
    `Mattia: ${designInstruction}`,
    "2026-11-29T21:59:01.994Z",
  ),
];

const report: {
  models?: [string, ChannelHandOffModel][];
  rows?: { id: string; kind: string | null }[];
  states?: Partial<Record<ChannelTask["state"], string | undefined>>;
  passed: boolean;
} = { passed: false };

try {
  const { models, merged } = channelHandOffs(messages, baseTasks, name);
  report.models = [...models];
  const memory = models.get("d9bd9916-4474-4a0b-8cb9-3888f778d31f");
  assert.equal(memory?.kind, "hand-off");
  const memoryJob = memory?.kind === "hand-off" ? memory.jobs[0] : undefined;
  assert.deepEqual(
    { title: memoryJob?.title, agent: memoryJob?.agentName, state: memoryJob?.state },
    {
      title: "New fork feature from Jacob",
      agent: "Donnie",
      state: { kind: "done", since: "2026-11-29T08:29:45.128Z", endedAt: "2026-11-29T08:47:45.000Z" },
    },
  );

  const workCard = channelWorkCard(
    { messages, tasks: baseTasks },
    (id) => name(id ?? ""),
    Date.parse("2026-11-30T12:00:00Z"),
  );
  const memoryCardJob = workCard.groups
    .flatMap((group) => group.agents.flatMap((agent) => agent.jobs))
    .find((job) => job.taskId === memoryJob?.taskId);
  const doneState = memoryJob?.state.kind === "done" ? memoryJob.state : undefined;
  const handOffMinutes =
    doneState?.endedAt === undefined
      ? null
      : Math.floor((Date.parse(doneState.endedAt) - Date.parse(doneState.since)) / 60_000);
  assert.equal(handOffMinutes, 17);
  assert.equal(memoryCardJob?.minutes, handOffMinutes, "The card chip and the work card row show the same time.");

  const batch = models.get("da550c36-c2df-4499-8863-c960ef8114d0");
  assert.equal(batch?.kind, "hand-off");
  assert.ok(merged.has("ed4efd21-908b-43f8-bb93-a0577d4a4ed2"), "Two hand-offs of one turn merge into one card.");
  if (batch?.kind === "hand-off") {
    assert.equal(
      batch.request,
      "And also did we improve the look of what I was askng Mattia about and t he ping issues",
    );
    assert.deepEqual(
      batch.jobs.map((job) => ({ title: job.title, state: job.state.kind })),
      [
        { title: "Ping marker and real status line", state: "working" },
        { title: "Channel work card", state: "waiting" },
      ],
    );
    const ping = batch.jobs[0];
    assert.ok(ping?.preview.startsWith("Two small display changes"), "The preview drops the greeting.");
    assert.equal(ping?.full, pingInstruction, "Opening the card shows the whole hand-off.");
    assert.deepEqual(ping?.files, ["007-build-ping-marker-and-real-status.md"]);
    assert.equal(ping?.full.includes("/home/ayvyr/"), true);
    assert.equal(ping?.preview.includes("/home/ayvyr/"), false, "The preview drops a path that has a file chip.");
    assert.deepEqual(batch.jobs[1]?.state, { kind: "waiting", after: "Ping marker and real status line" });
  }

  const design = models.get("259e53dd-a1ef-4710-a340-6dbedcc37e80");
  assert.equal(design?.kind === "hand-off" ? design.request : "none", undefined, "No quote without a person message.");

  const note = models.get("channel-reply-66470501-712d-49e2-9a4e-078ba43a87f9");
  assert.deepEqual(
    note && {
      kind: note.kind,
      to: note.kind === "note" ? note.toName : "",
      job: note.kind === "note" ? note.jobTitle : "",
    },
    {
      kind: "note",
      to: "Donnie",
      job: "New fork feature from Jacob",
    },
  );
  for (const id of ["lead-chose-marker", "leo-answer", JACOB_REQUEST, "channel-result-memory"])
    assert.equal(models.has(id), false, `${id} is not a hand-off.`);

  const rows = channelConversationRows(messages, baseTasks, (text) => text);
  report.rows = rows.map((row) => ({ id: row.id, kind: row.handOff?.kind ?? null }));
  const handOffRows = rows.filter((row) => row.handOff).map((row) => row.id);
  assert.deepEqual(handOffRows, [
    "d9bd9916-4474-4a0b-8cb9-3888f778d31f",
    "channel-reply-66470501-712d-49e2-9a4e-078ba43a87f9",
    "da550c36-c2df-4499-8863-c960ef8114d0",
    "259e53dd-a1ef-4710-a340-6dbedcc37e80",
  ]);
  assert.equal(
    rows.some((row) => row.id === "ed4efd21-908b-43f8-bb93-a0577d4a4ed2"),
    false,
  );
  assert.equal(rows.find((row) => row.id === "leo-answer")?.handOff, undefined);
  const stored = rows.find((row) => row.id === "da550c36-c2df-4499-8863-c960ef8114d0");
  assert.equal(stored?.body, `Donnie: ${pingInstruction}`, "The stored text stays the same.");

  const stateOf = (state: ChannelTask["state"]) => {
    const tasks = baseTasks.map((item) => (item.id === "design-check" ? { ...item, state } : item));
    const model: ChannelHandOffModel | undefined = channelHandOffs(messages, tasks, name).models.get(
      "259e53dd-a1ef-4710-a340-6dbedcc37e80",
    );
    return model?.kind === "hand-off" ? model.jobs[0]?.state.kind : undefined;
  };
  report.states = {
    queued: stateOf("queued"),
    running: stateOf("running"),
    completed: stateOf("completed"),
    failed: stateOf("failed"),
    paused: stateOf("paused"),
    cancelled: stateOf("cancelled"),
  };
  assert.deepEqual(report.states, {
    queued: "waiting",
    running: "working",
    completed: "done",
    failed: "failed",
    paused: "stopped",
    cancelled: "stopped",
  });
  report.passed = true;
} finally {
  process.stdout.write(`${writeReport("channel-hand-off-e2e", report)}\n`);
}
