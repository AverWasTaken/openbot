import type { AgentRuntimeSnapshot, QueueHold } from "@openbot/contracts/ipc";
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
      }}
    />
  ),
};
