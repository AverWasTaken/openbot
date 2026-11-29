import {
  type AgentRuntimeSnapshot,
  type Channel,
  type ChannelMessage,
  type ChannelTask,
  type ConversationMessage,
  ROUTINE_QUIET_ANSWER_ITEM_TYPE,
  type RoutineRunConversationEventStatus,
  routineRunConversationEventItemType,
} from "@openbot/contracts/ipc";
import type { Meta, StoryObj } from "storybook-solidjs-vite";
import { requireFixture, STORY_AGENT_SUMMARIES } from "./fixtures";
import { PrototypeApp } from "./prototype-support";

const agent = requireFixture(STORY_AGENT_SUMMARIES[0], "Routine owner");
const createdAt = "2026-11-28T22:00:00.000Z";

function runMarker(id: string, name: string, status: RoutineRunConversationEventStatus): ConversationMessage {
  return {
    id: `${id}-${status}`,
    author: "system",
    source: "system",
    text: name,
    status: "completed",
    createdAt,
    itemType: routineRunConversationEventItemType(status, id, id),
  };
}

function runRequest(id: string, name: string): ConversationMessage {
  return {
    id: `${id}-request`,
    turnId: id,
    author: "user",
    source: "routine",
    text: "Check for changes.",
    status: "completed",
    createdAt,
    routine: { routineId: id, runId: id, name, scheduledFor: createdAt },
  };
}

function report(turnId: string, text: string, itemType?: string): ConversationMessage {
  return { id: `${turnId}-reply`, turnId, author: "assistant", status: "completed", text, createdAt, itemType };
}

const directMessages = [
  runRequest("mail", "Email Watch"),
  runMarker("mail", "Email Watch", "running"),
  runMarker("mail", "Email Watch", "succeeded"),
  report("mail", "Three new messages need a reply."),
  runRequest("quiet", "Quiet Watch"),
  runMarker("quiet", "Quiet Watch", "succeeded"),
  report("quiet", "Quiet result for the run details.", ROUTINE_QUIET_ANSWER_ITEM_TYPE),
  runMarker("live", "Current Watch", "running"),
  runRequest("queued", "Queued Watch"),
  runRequest("failure", "Failed Watch"),
  runMarker("failure", "Failed Watch", "running"),
  runMarker("failure", "Failed Watch", "failed"),
  report("failure", "The mail service stopped responding."),
  runMarker("attention", "Pending Watch", "running"),
  runMarker("attention", "Pending Watch", "needs-attention"),
  runMarker("skip", "Skipped Watch", "cancelled"),
];

const channelThreadId = "routine-channel-thread";
const channel: Channel = {
  id: "routine-channel",
  name: "Routine channel",
  title: "",
  instructions: "",
  members: [{ agentId: agent.id }],
  leadAgentId: agent.id,
  archived: false,
  revision: 1,
  createdAt,
};

function channelRun(id: string, name: string, state: ChannelTask["state"], sequence: number) {
  const entry: ChannelMessage = {
    id,
    channelId: channel.id,
    sequence,
    author: { kind: "member", id: `routine:${id}`, name },
    taskId: id,
    superseded: false,
    message: { id, author: "user", text: "Check for changes.", createdAt, status: "completed" },
  };
  const task: ChannelTask = {
    id,
    channelId: channel.id,
    parentTaskId: null,
    rootTaskId: id,
    ownerAgentId: agent.id,
    requestMessageId: id,
    instruction: entry.message.text,
    attachmentDraftIds: [],
    expectedResult: "",
    sourceMessageIds: [id],
    dependencies: [],
    resources: [],
    state,
    revision: 0,
    assignmentCount: 1,
    error: state === "failed" ? "The inbox is offline." : null,
  };
  return { entry, task };
}

const runs = [
  channelRun("channel-done", "Channel Watch", "completed", 1),
  channelRun("channel-running", "Channel Current Watch", "running", 3),
  channelRun("channel-failed", "Channel Failed Watch", "failed", 4),
  channelRun("channel-approval", "Channel Approval Watch", "running", 5),
  channelRun("channel-quiet", "Channel Quiet Watch", "completed", 7),
];

function channelReply(turnId: string, sequence: number, text: string, itemType?: string): ChannelMessage {
  const message = report(turnId, text, itemType);
  return {
    id: message.id,
    channelId: channel.id,
    sequence,
    author: { kind: "agent", id: agent.id, name: agent.name },
    taskId: turnId,
    superseded: false,
    message,
  };
}

const channelMessages = [
  ...runs.map(({ entry }) => entry),
  channelReply("channel-done", 2, "The weekly summary is ready."),
  channelReply("channel-approval", 6, "I am checking the files.", "commentary"),
].sort((left, right) => left.sequence - right.sequence);

const runtimeSnapshot: AgentRuntimeSnapshot = {
  agents: [],
  activeTurns: [],
  work: [],
  latestMessages: [],
  attentionComplete: true,
  pendingPrompts: [],
  pendingApprovals: [
    {
      requestId: "channel-approval-request",
      agentId: agent.id,
      threadId: channelThreadId,
      turnId: "channel-approval",
      kind: "command",
      command: "true",
      cwd: null,
      reason: "Approve the channel routine check.",
      grantRoot: null,
      permissions: null,
      truncated: false,
    },
  ],
  pendingBrowserTakeovers: [],
  failedTurns: [],
};

function RoutineRunVisibility() {
  return (
    <PrototypeApp
      options={{
        agents: [agent],
        snapshots: {
          [agent.id]: {
            agentId: agent.id,
            threadId: agent.threadId,
            activeTurnId: null,
            revision: 1,
            messages: directMessages,
          },
        },
        channels: [{ channel, messages: channelMessages }],
        runtimeSnapshot,
        queues: {},
      }}
      setup={(mock) => {
        const listChannels = mock.api.agent.listChannels;
        mock.api.agent.listChannels = async () =>
          (await listChannels()).map((item) => ({
            ...item,
            threads: [{ agentId: agent.id, threadId: channelThreadId }],
          }));
        mock.api.agent.readChannel = async () => ({
          channel,
          messages: channelMessages,
          tasks: runs.map(({ task }) => task),
          olderCursor: null,
          throughSequence: channelMessages.length,
        });
      }}
    />
  );
}

const meta = {
  title: "Conversation/Routine Run Visibility",
  component: RoutineRunVisibility,
  parameters: { layout: "fullscreen" },
} satisfies Meta<typeof RoutineRunVisibility>;

export default meta;
type Story = StoryObj<typeof meta>;

export const RoutineChats: Story = {};
