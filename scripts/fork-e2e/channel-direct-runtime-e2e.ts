import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { AgentSummary, ChannelTask } from "@openbot/contracts/ipc";
import { reconcileQueuesWithRuntimeWork } from "@openbot/team-client/dynamic-island-coordinator";
import { computeSidebarAgentStates, isAgentWorking } from "@openbot/ui/features/sidebar/sidebar-agent-states";
import { Effect } from "effect";
import { ChannelImages } from "../../src/backend/channel-images";
import { ChannelService } from "../../src/backend/channel-service";
import { runCauseEffect } from "../../src/backend/effect-boundary";
import { MailboxStore } from "../../src/backend/mailbox-store";
import { OpenBotDatabase } from "../../src/backend/openbot-database";
import { writeReport } from "../channel-e2e-support";

const PERSON = { id: "member-jacob", name: "Jacob" };
const WAIT_MS = 10_000;

const agent = (id: string, name: string): AgentSummary => ({
  id,
  name,
  title: "",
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
const leo = agent("agent-leo", "Leo");
const donnie = agent("agent-donnie", "Donnie");
const mattia = agent("agent-mattia", "Mattia");
const agents = [leo, donnie, mattia];

const report: {
  runtimeWorkAgents?: string[];
  subtaskDelivery?: { status: string; channel: boolean };
  clientQueue?: { donnieRunning: number; mattiaRunning: number };
  sidebar?: { donnie: string | null; mattia: string | null };
  avatarAndDock?: { donnieWorking: boolean; mattiaWorking: boolean };
  passed: boolean;
} = { passed: false };

async function until<T>(read: () => T | undefined | null, what: string): Promise<T> {
  const deadline = Date.now() + WAIT_MS;
  for (;;) {
    const value = read();
    if (value !== undefined && value !== null) return value;
    if (Date.now() > deadline) throw new Error(`Timed out: ${what}`);
    await new Promise((done) => setTimeout(done, 10));
  }
}

const directory = await mkdtemp(join(tmpdir(), "openbot-channel-direct-runtime-"));
const database = new OpenBotDatabase(directory);
let service: ChannelService | null = null;

try {
  await Effect.runPromise(database.initialize());
  const mailbox = new MailboxStore(directory, join(directory, "shared"), database);
  service = new ChannelService(database, mailbox, new ChannelImages(join(directory, "channel-images")), {
    agents: () => agents,
    generate: () => Effect.die(new Error("No routing runs in this test.")),
    schedule: () => {},
    interrupt: () => Effect.void,
    busy: () => false,
    changed: () => {},
    error: (error) => {
      throw error;
    },
  });
  const channels = service;
  const channelId = randomUUID();
  await runCauseEffect(
    channels.command(
      {
        type: "save",
        operationId: randomUUID(),
        channelId,
        draft: {
          name: "OpenBot Fork",
          title: "",
          instructions: "",
          members: [leo, donnie].map((item) => ({ agentId: item.id })),
          leadAgentId: leo.id,
        },
      },
      PERSON,
    ),
  );
  await runCauseEffect(
    channels.command(
      {
        type: "send",
        operationId: randomUUID(),
        channelId,
        text: "Fix the typing dots in the direct chat.",
        recipientAgentId: leo.id,
        replyToMessageId: null,
        attachmentDraftIds: [],
      },
      PERSON,
    ),
  );
  const root = await until(
    () => channels.store.tasks(channelId).find((task) => task.parentTaskId === null),
    "the request task",
  );
  const leadTurn = await until(
    () => channels.store.assignments(channelId).find((item) => item.taskId === root.id && item.deliveryId),
    "the lead's delivery",
  );
  const subtask: ChannelTask = {
    ...root,
    id: randomUUID(),
    parentTaskId: root.id,
    ownerAgentId: donnie.id,
    requestMessageId: randomUUID(),
    instruction: "Fix the runtime snapshot.",
    sourceMessageIds: [],
    dependencies: [],
    state: "queued",
    revision: 1,
    assignmentCount: 0,
  };
  channels.store.update(channels.store.get(channelId), {
    tasks: [{ ...root, state: "waiting", dependencies: [subtask.id] }, subtask],
    assignments: [{ ...leadTurn, state: "completed" }],
  });
  if (leadTurn.deliveryId) await Effect.runPromise(mailbox.markTerminal(leadTurn.deliveryId, "completed"));
  await runCauseEffect(channels.wake(channelId));
  const work = await until(
    () => channels.store.assignments(channelId).find((item) => item.taskId === subtask.id && item.deliveryId),
    "the sub-task delivery",
  );
  const deliveryId = work.deliveryId ?? "";
  await Effect.runPromise(mailbox.markStarting(deliveryId));
  await Effect.runPromise(mailbox.markRunning(deliveryId, `turn-${randomUUID()}`));
  const stored = mailbox.getDelivery(deliveryId);
  report.subtaskDelivery = {
    status: stored?.delivery.status ?? "missing",
    channel: stored?.channelId === channelId,
  };
  assert.deepEqual(report.subtaskDelivery, { status: "running", channel: true });

  const direct = await Effect.runPromise(
    mailbox.enqueue({ sender: { kind: "user" }, recipientAgentIds: [mattia.id], text: "A direct message." }),
  );
  const directId = direct.deliveries[0]?.id ?? "";
  await Effect.runPromise(mailbox.markStarting(directId));
  await Effect.runPromise(mailbox.markRunning(directId, `turn-${randomUUID()}`));

  const runtimeWork = mailbox.listRuntimeWork(
    agents.map((item) => item.id),
    new Map(),
  );
  report.runtimeWorkAgents = runtimeWork.map((item) => item.agentId);
  assert.deepEqual(report.runtimeWorkAgents, [mattia.id], "The host listed channel work as direct-chat work.");

  const queues = reconcileQueuesWithRuntimeWork({}, runtimeWork, new Map());
  const running = (agentId: string) =>
    queues[agentId]?.deliveries.filter((item) => item.status === "starting" || item.status === "running").length ?? 0;
  report.clientQueue = { donnieRunning: running(donnie.id), mattiaRunning: running(mattia.id) };
  assert.deepEqual(report.clientQueue, { donnieRunning: 0, mattiaRunning: 1 });

  const states = computeSidebarAgentStates({
    agentIds: [donnie.id, mattia.id],
    activeTurns: {},
    queues,
    unreadReplies: {},
    recentReplies: {},
    pendingPrompts: {},
    pendingApprovals: {},
    failedTurns: {},
  });
  report.sidebar = { donnie: states[donnie.id]?.kind ?? null, mattia: states[mattia.id]?.kind ?? null };
  assert.deepEqual(report.sidebar, { donnie: null, mattia: "working" });
  report.avatarAndDock = {
    donnieWorking: isAgentWorking(donnie.id, {}, queues),
    mattiaWorking: isAgentWorking(mattia.id, {}, queues),
  };
  assert.deepEqual(report.avatarAndDock, { donnieWorking: false, mattiaWorking: true });
  report.passed = true;
} finally {
  if (service) await Effect.runPromise(service.stop());
  database.close();
  await rm(directory, { recursive: true, force: true });
  process.stdout.write(`${writeReport("channel-direct-runtime-e2e", report)}\n`);
}
