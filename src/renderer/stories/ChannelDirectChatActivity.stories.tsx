import type { AgentRuntimeSnapshot, QueueDelivery, QueueHold } from "@openbot/contracts/ipc";
import { onCleanup } from "solid-js";
import type { Meta, StoryObj } from "storybook-solidjs-vite";
import { requireFixture, STORY_AGENT_SUMMARIES, STORY_SNAPSHOTS } from "./fixtures";
import { PrototypeApp } from "./prototype-support";

const channelOnly = requireFixture(STORY_AGENT_SUMMARIES[0], "Channel-only agent");
const directOnly = requireFixture(STORY_AGENT_SUMMARIES[1], "Direct-chat agent");
const both = requireFixture(STORY_AGENT_SUMMARIES[2], "Agent with both kinds of work");
const agents = [channelOnly, directOnly, both];

const activeTurns = [directOnly, both].map((agent) => ({
  agentId: agent.id,
  threadId: requireFixture(agent.threadId ?? undefined, "Agent thread"),
  turnId: `direct-turn-${agent.id}`,
}));

const snapshots = Object.fromEntries(
  agents.map((agent) => [
    agent.id,
    {
      ...requireFixture(STORY_SNAPSHOTS[agent.id], "Agent conversation"),
      messages: [],
      activeTurnId: activeTurns.find(({ agentId }) => agentId === agent.id)?.turnId ?? null,
    },
  ]),
);
const runtimeSnapshot: AgentRuntimeSnapshot = {
  agents: [],
  activeTurns,
  work: [],
  latestMessages: [],
  attentionComplete: true,
  pendingPrompts: [],
  pendingApprovals: [],
  pendingBrowserTakeovers: [],
  failedTurns: [],
};

const hold = (agentId: string): QueueHold => ({
  reason: "channel-task",
  agentId,
  channelId: "operations",
  channelName: "Operations",
});

const queuedDelivery: QueueDelivery = {
  id: "operations-dm-delivery",
  messageId: "operations-dm-message",
  recipientAgentId: channelOnly.id,
  sender: { kind: "user" },
  text: "Send me the summary when you are free.",
  attachments: [],
  replyToMessageId: null,
  status: "queued",
  position: 1,
  turnId: null,
  error: null,
  createdAt: "2026-11-29T02:00:00Z",
};

const meta = {
  title: "Conversation/Channel Direct Chat Activity",
  component: PrototypeApp,
  parameters: { layout: "fullscreen" },
} satisfies Meta<typeof PrototypeApp>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Active: Story = {
  render: () => (
    <PrototypeApp
      options={{ agents, snapshots, runtimeSnapshot, queues: {} }}
      setup={(mock) => {
        mock.setQueueSnapshot(channelOnly.id, [], hold(channelOnly.id));
        mock.setQueueSnapshot(both.id, [], hold(both.id));
        const queueMessage = () => mock.setQueueSnapshot(channelOnly.id, [queuedDelivery], hold(channelOnly.id));
        const cancelMessage = () =>
          mock.setQueueSnapshot(
            channelOnly.id,
            [{ ...queuedDelivery, status: "cancelled", position: null }],
            hold(channelOnly.id),
          );
        window.addEventListener("story-dm-queued", queueMessage);
        window.addEventListener("story-dm-cancelled", cancelMessage);
        onCleanup(() => {
          window.removeEventListener("story-dm-queued", queueMessage);
          window.removeEventListener("story-dm-cancelled", cancelMessage);
        });
      }}
    />
  ),
};
