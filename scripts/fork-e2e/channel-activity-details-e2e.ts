import assert from "node:assert/strict";
import type { ChannelMessage, ChannelPage, ChannelTask } from "@openbot/contracts/ipc";
import type { AgentStep } from "@openbot/ui/features/conversation/AgentSteps";
import {
  channelWorkerStatus,
  channelWorkerTask,
  withoutPingedAssignments,
} from "../../src/renderer/src/features/channels/channel-activity-details";
import {
  channelConversationRows,
  channelWorkers,
} from "../../src/renderer/src/features/channels/channel-conversation-rows";
import { writeReport } from "../channel-e2e-support";

const CHANNEL = "55d378f0-2810-43d6-9933-9f3d2a12ee79";
const LEO = "agent-5e5a8226-7777-4e19-bd92-a3df58a5761a";
const MATTIA = "agent-3f8ab6a5-d927-4412-b425-820d5537a1e5";
const DONNIE = "agent-69998612-15cf-46f1-973c-54ba7998676b";
const JACOB = { kind: "member" as const, id: "f9dd76ff-d311-41a5-bc8a-7b6e80e6c17e", name: "Team member" };
const LEAD = { kind: "agent" as const, id: LEO, name: "Leo" };

function message(
  sequence: number,
  id: string,
  author: ChannelMessage["author"],
  taskId: string | null,
  text: string,
  itemType?: string,
): ChannelMessage {
  return {
    id,
    channelId: CHANNEL,
    taskId,
    author,
    sequence,
    superseded: false,
    message: {
      id,
      text,
      author: author.kind === "member" ? "user" : "system",
      createdAt: `2026-11-29T08:${String(sequence % 60).padStart(2, "0")}:00.000Z`,
      status: "completed",
      ...(itemType ? { itemType } : {}),
    },
  };
}

function task(
  id: string,
  owner: string,
  requestMessageId: string,
  instruction: string,
  state: ChannelTask["state"],
  parentTaskId: string | null = null,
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
  };
}

const assigned = (agentId: string) => `channel-routing-event:assigned:${agentId}`;
const continued = (agentId: string) => `channel-routing-event:continued:${agentId}`;

const pingText =
  "Also @[Mattia](agent:agent-3f8ab6a5-d927-4412-b425-820d5537a1e5) @[image.png](attachment:2af6f14f-645c-4e69-a690-7a641b6ce5f5)Whenever I ping a bot in a chat and the message gets sent, it says assigned to Matia, but obviously it's assigned because I pinged the bot, so that's kind of redundant, no?";
const leoPingText =
  "@[Leo](agent:agent-5e5a8226-7777-4e19-bd92-a3df58a5761a) Please review what Mattia has mocked up for Donnie later on";
const plainText = "And also did we improve the look of what I was askng Mattia about and t he ping issues";
const handOff =
  'Ping marker and real status line\nHey Donnie, two small display changes from Mattia\'s designs, in one pull request. First: hide "Assigned to X" in a channel when Jacob pinged exactly that agent, and keep it when the lead chose who works on it.';

const tasks = [
  task("4184fdab-c8ae-4366-9095-3c07f2079a00", MATTIA, "6cb24375-b434-4ca6-96d8-961ed5e94a89", pingText, "completed"),
  task("f752d17d-5074-43db-983b-8d02e7970e73", LEO, "e1d6ba42-1edd-49bd-a22e-a5531ca203cc", leoPingText, "completed"),
  task("f752d17d-donnie", DONNIE, "e1d6ba42-1edd-49bd-a22e-a5531ca203cc", leoPingText, "completed"),
  task("9ea6258d-c533-4ad7-8b1e-fab3e92c70d9", LEO, "70dde7c8-2452-45c5-b210-7f113a7607b6", plainText, "waiting"),
  task(
    "9f54e326-fd71-4952-b72e-adbad80bba13",
    DONNIE,
    "70dde7c8-2452-45c5-b210-7f113a7607b6",
    handOff,
    "running",
    "9ea6258d-c533-4ad7-8b1e-fab3e92c70d9",
  ),
  task("continued-task", MATTIA, "6cb24375-b434-4ca6-96d8-961ed5e94a89", pingText, "completed"),
];

const messages = [
  message(588, "6cb24375-b434-4ca6-96d8-961ed5e94a89", JACOB, tasks[0]?.id ?? null, pingText),
  message(
    589,
    "2efa1534-8d49-4e15-ab00-9be2b0530c59",
    LEAD,
    tasks[0]?.id ?? null,
    "Assigned to Mattia.",
    assigned(MATTIA),
  ),
  message(590, "continued-marker", LEAD, "continued-task", "Continuing existing work with Mattia.", continued(MATTIA)),
  message(601, "e1d6ba42-1edd-49bd-a22e-a5531ca203cc", JACOB, tasks[1]?.id ?? null, leoPingText),
  message(602, "leo-marker", LEAD, tasks[1]?.id ?? null, "Assigned to Leo.", assigned(LEO)),
  message(603, "donnie-extra-marker", LEAD, "f752d17d-donnie", "Assigned to Donnie.", assigned(DONNIE)),
  message(625, "70dde7c8-2452-45c5-b210-7f113a7607b6", JACOB, tasks[3]?.id ?? null, plainText),
  message(626, "lead-chose-marker", LEAD, tasks[4]?.id ?? null, "Assigned to Donnie.", assigned(DONNIE)),
];

const report: {
  markers?: { action: string; agentIds: string[]; after: number }[];
  hiddenMarkers?: number;
  status?: { realStep: string | undefined; noStep: string | undefined; progress: string | undefined };
  task?: { handOff: unknown; leadingMention: unknown; none: unknown };
  workers?: string[];
  passed: boolean;
} = { passed: false };

try {
  const rows = channelConversationRows(messages, tasks, (text) => text);
  const markerRows = rows.flatMap((row, index) =>
    row.actionMarker?.kind === "channel-routing"
      ? [
          {
            action: row.actionMarker.action,
            agentIds: row.actionMarker.agentIds,
            after: messages.findIndex((entry) => entry.id === rows[index - 1]?.id),
          },
        ]
      : [],
  );
  report.markers = markerRows.map((marker) => ({ ...marker, after: messages[marker.after]?.sequence ?? -1 }));
  assert.deepEqual(
    report.markers.map(({ action, agentIds }) => ({ action, agentIds })),
    [
      { action: "continued", agentIds: [MATTIA] },
      { action: "assigned", agentIds: [DONNIE] },
      { action: "assigned", agentIds: [DONNIE] },
    ],
    "Only the markers that say something new stay.",
  );
  report.hiddenMarkers = messages.length - withoutPingedAssignments(messages, tasks).length;
  assert.equal(report.hiddenMarkers, 2);

  const realStep: AgentStep = {
    id: "rs_08d5fbc04013273e016b0bc403be8887d0a6d90fb9d423758f",
    kind: "thinking",
    text: "**Checking the restart log**\n\n**Inspecting fake ACP models**",
  };
  report.status = {
    realStep: channelWorkerStatus([realStep]),
    noStep: channelWorkerStatus([]),
    progress: channelWorkerStatus([realStep, { id: "line", kind: "progress", text: "Writing the core file now." }]),
  };
  assert.deepEqual(report.status, {
    realStep: "Inspecting fake ACP models",
    noStep: undefined,
    progress: "Writing the core file now.",
  });

  const leoRunning = tasks.map((item) => (item.id === tasks[1]?.id ? { ...item, state: "running" as const } : item));
  report.task = {
    handOff: channelWorkerTask(tasks, DONNIE),
    leadingMention: channelWorkerTask(leoRunning, LEO)?.title,
    none: channelWorkerTask(tasks, MATTIA) ?? null,
  };
  const handOffTask = channelWorkerTask(tasks, DONNIE);
  assert.equal(handOffTask?.title, "Ping marker and real status line");
  assert.ok(handOffTask?.full.includes('hide "Assigned to X"'), "The hover text keeps the whole hand-off.");
  assert.equal(report.task.leadingMention, "Please review what Mattia has mocked up for Donnie later on");
  assert.equal(report.task.none, null);

  const page: ChannelPage = {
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
    tasks: tasks.map((item) => (item.id === tasks[3]?.id ? { ...item, state: "running" as const } : item)),
    olderCursor: null,
    throughSequence: 626,
  };
  report.workers = channelWorkers(page, [], "Agent", new Set()).map((worker) => worker.id);
  assert.deepEqual(report.workers, [DONNIE], "Leo's running request is in the work card, not the working line.");
  report.passed = true;
} finally {
  process.stdout.write(`${writeReport("channel-activity-details-e2e", report)}\n`);
}
