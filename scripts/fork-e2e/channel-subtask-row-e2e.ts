import assert from "node:assert/strict";
import type { Channel, ChannelMessage, ChannelPage, ChannelTask } from "@openbot/contracts/ipc";
import { markdownPreviewText } from "@openbot/contracts/markdown-preview-text";
import { currentText } from "@openbot/ui/text";
import {
  channelConversationRows,
  channelWorkers,
} from "../../src/renderer/src/features/channels/channel-conversation-rows";
import { newestStatusTitle } from "../../src/renderer/src/features/channels/channel-subtask-rows";
import { channelWorkCard } from "../../src/renderer/src/features/channels/channel-work-card";
import { createTurnSteps } from "../../src/renderer/src/features/conversation/turn-steps";
import { writeReport } from "../channel-e2e-support";

const leo = { id: "agent-leo", name: "Leo" };
const donnie = { id: "agent-donnie", name: "Donnie" };
const channel: Channel = {
  id: "openbot-fork",
  name: "OpenBot Fork",
  title: "",
  instructions: "",
  members: [{ agentId: leo.id }, { agentId: donnie.id }],
  leadAgentId: leo.id,
  archived: false,
  revision: 1,
  createdAt: "2026-11-29T06:00:00.000Z",
};
const task = (id: string, owner: string, state: ChannelTask["state"], parentTaskId: string | null): ChannelTask => ({
  id,
  channelId: channel.id,
  parentTaskId,
  rootTaskId: "root",
  ownerAgentId: owner,
  requestMessageId: `request-${id}`,
  instruction: id === "root" ? "Fix the channel bugs" : "Fix the direct chat working status",
  attachmentDraftIds: [],
  expectedResult: "",
  sourceMessageIds: [],
  dependencies: [],
  resources: [],
  state,
  revision: 1,
  assignmentCount: 1,
  error: null,
});
const subtask = task("subtask", donnie.id, "running", "root");
const turnId = "01a225ea-e62d-7771-91bc-3950e64e3cb5";
const reasoning = (sequence: number, id: string, text: string, createdAt: string): ChannelMessage => ({
  id,
  channelId: channel.id,
  sequence,
  author: { kind: "agent", id: donnie.id, name: donnie.name },
  taskId: subtask.id,
  superseded: false,
  message: { id, turnId, author: "assistant", text, createdAt, status: "streaming", itemType: "commentary" },
});
const messages = [
  reasoning(
    446,
    "rs_08d5fbc04013273e016b0bc3f2a9cc87d0b31f17b99d79709b",
    "**Stabilizing UI leak assertion**\n\n**Preparing activity capture**",
    "2026-11-29T06:19:30.783Z",
  ),
  reasoning(
    447,
    "rs_08d5fbc04013273e016b0bc403be8887d0a6d90fb9d423758f",
    "**Checking the restart log**\n\n**Inspecting fake ACP models**",
    "2026-11-29T06:19:47.780Z",
  ),
];
const page: ChannelPage = {
  channel,
  messages,
  tasks: [task("root", leo.id, "waiting", null), subtask],
  olderCursor: null,
  throughSequence: 447,
};
const report: {
  rawStep?: string;
  rowPreview?: string;
  stepRowsWhileRunning?: number;
  cardStatus?: string;
  workers?: string[];
  workersWithoutWaitingParent?: string[];
  passed: boolean;
} = { passed: false };

try {
  const text = currentText();
  report.stepRowsWhileRunning = channelConversationRows(page.messages, page.tasks, text.sourceText).filter(
    (row) => row.kind === "thinking",
  ).length;
  report.cardStatus = channelWorkCard(page, (id) => id ?? "").groups[0]?.agents[0]?.jobs[0]?.status;
  assert.equal(report.stepRowsWhileRunning, 0, "The running job's lines are in the card, not in a steps row.");
  assert.equal(report.cardStatus, "Inspecting fake ACP models");
  const read = { ...task("root", leo.id, "waiting", null), seenDependencies: [subtask.id] };
  const ended = { ...page, tasks: [read, { ...subtask, state: "completed" as const }] };
  const rows = channelConversationRows(ended.messages, ended.tasks, text.sourceText);
  const turnSteps = createTurnSteps({ messages: () => rows, lines: () => undefined, activeTurnId: () => turnId });
  const step = turnSteps.stepsOfTurn(turnId).findLast((item) => item.kind === "thinking" || item.kind === "progress");
  report.rawStep = step?.kind === "thinking" || step?.kind === "progress" ? step.text : undefined;
  report.rowPreview = markdownPreviewText(newestStatusTitle(report.rawStep) ?? "");
  report.workers = channelWorkers(page, [], "Agent", new Set()).map((worker) => worker.id);
  assert.equal(report.rowPreview, "Inspecting fake ACP models");
  assert.deepEqual(report.workers, []);
  const parentRunning = { ...page, tasks: [task("root", leo.id, "running", null), subtask] };
  report.workersWithoutWaitingParent = channelWorkers(parentRunning, [], "Agent", new Set()).map((worker) => worker.id);
  assert.deepEqual(
    report.workersWithoutWaitingParent,
    [donnie.id],
    "Leo's running request is in the work card, not the working line.",
  );
  report.passed = true;
} finally {
  process.stdout.write(`${writeReport("channel-subtask-row-e2e", report)}\n`);
}
