import type { Channel, ChannelMessage, ChannelTask, ConversationSubagent } from "@openbot/contracts/ipc";
import { onCleanup } from "solid-js";
import type { Meta, StoryObj } from "storybook-solidjs-vite";
import {
  CHANNEL_STORY_CHIEF as chief,
  CHANNEL_STORY_RESEARCH as research,
  CHANNEL_STORY_SALES as sales,
} from "./channel-story-support";
import { PrototypeApp } from "./prototype-support";

const channel: Channel = {
  id: "subtask-review",
  name: "Sub-task review",
  title: "",
  instructions: "",
  members: [chief, research, sales].map(({ id }) => ({ agentId: id })),
  leadAgentId: chief.id,
  archived: false,
  revision: 1,
  createdAt: "2026-11-28T22:00:00Z",
};

function task(id: string, state: ChannelTask["state"], ownerAgentId: string, instruction: string): ChannelTask {
  return {
    id,
    channelId: channel.id,
    parentTaskId: id === "root" ? null : "root",
    rootTaskId: "root",
    ownerAgentId,
    requestMessageId: "request",
    instruction,
    attachmentDraftIds: [],
    expectedResult: "",
    sourceMessageIds: [],
    dependencies: [],
    resources: [],
    state,
    revision: 0,
    assignmentCount: state === "queued" ? 0 : 1,
    error: null,
  };
}

const root = task("root", "waiting", chief.id, "Review the report");
const working = task("running", "running", research.id, "Verify the **revenue** numbers");
const queued = task("queued", "queued", sales.id, "List the leads by region");
const finished = task("finished", "completed", sales.id, "Confirm the report date");
const failed = {
  ...task("failed", "failed", research.id, "Check the archived copy"),
  error: "The archive is offline.",
};
const waiting = task("waiting", "waiting", chief.id, "Compare the regional totals");
const paused = {
  ...task("paused", "paused", chief.id, "Find the original spreadsheet"),
  error: "Stopped. Continue or reassign this task.",
};

function status(task: ChannelTask, sequence: number, text: string): ChannelMessage {
  const id = `status-${sequence}`;
  const agent = [chief, research, sales].find((member) => member.id === task.ownerAgentId);
  return {
    id,
    channelId: channel.id,
    sequence,
    author: { kind: "agent", id: task.ownerAgentId ?? "", name: agent?.name ?? "" },
    taskId: task.id,
    superseded: false,
    message: {
      id,
      turnId: `turn-${task.id}`,
      author: "assistant",
      itemType: "commentary",
      text,
      status: task.state === "running" ? "streaming" : "completed",
      createdAt: `2026-11-28T22:00:0${sequence}Z`,
    },
  };
}

function request(): ChannelMessage {
  return {
    id: "request",
    channelId: channel.id,
    sequence: 0,
    author: { kind: "member", id: "person", name: "You" },
    taskId: root.id,
    superseded: false,
    message: {
      id: "request",
      author: "user",
      text: "Can the team review the report before Friday?",
      status: "completed",
      createdAt: new Date(Date.now() - 6 * 60_000).toISOString(),
    },
  };
}

function handOff(target: ChannelTask, minutesAgo: number): ChannelMessage {
  const id = `hand-off-${target.id}`;
  const agent = [chief, research, sales].find((member) => member.id === target.ownerAgentId);
  return {
    id,
    channelId: channel.id,
    sequence: 3,
    author: { kind: "agent", id: chief.id, name: chief.name },
    taskId: root.id,
    superseded: false,
    message: {
      id,
      author: "system",
      text: `${agent?.name ?? ""}: ${target.instruction}`,
      status: "completed",
      createdAt: new Date(Date.now() - minutesAgo * 60_000).toISOString(),
    },
  };
}

function helper(title: string, status: ConversationSubagent["status"]): ConversationSubagent {
  const startedAt = new Date(Date.now() - 3 * 60_000).toISOString();
  return {
    id: `helper-${title}`,
    title,
    agentType: "general-purpose",
    prompt: null,
    status,
    startedAt,
    endedAt: status === "running" ? null : startedAt,
    steps: [],
    error: null,
  };
}

function helpers(task: ChannelTask, sequence: number, list: ConversationSubagent[]): ChannelMessage {
  const id = `helpers-${task.id}`;
  const agent = [chief, research, sales].find((member) => member.id === task.ownerAgentId);
  return {
    id,
    channelId: channel.id,
    sequence,
    author: { kind: "agent", id: task.ownerAgentId ?? "", name: agent?.name ?? "" },
    taskId: task.id,
    superseded: false,
    message: {
      id,
      turnId: `turn-${task.id}`,
      author: "assistant",
      itemType: "subagents",
      subagents: list,
      text: list.map((item) => `- ${item.title}`).join("\n"),
      status: task.state === "running" ? "streaming" : "completed",
      createdAt: new Date(Date.now() - 3 * 60_000).toISOString(),
    },
  };
}

const runningHelpers = [
  helper("Compare revenue with the ledger", "running"),
  helper("Check the currency rates", "completed"),
  helper("Recount the regional totals", "completed"),
];
const leads = task("leads", "queued", sales.id, "Sort the leads by size");

function firstMessage(task: ChannelTask, sequence: number, text: string): ChannelMessage {
  const entry = status(task, sequence, text);
  const id = `turn-${task.id}:narration:0`;
  return { ...entry, id, message: { ...entry.message, id } };
}

type Jobs = "all" | "one" | "two-agents";

function storyTasks(jobs: Jobs): ChannelTask[] {
  if (jobs === "one") return [root, working];
  if (jobs === "two-agents") return [root, working, waiting, queued, leads];
  return [root, working, queued, finished, paused, failed, waiting];
}

function ChannelSubtaskStatus(props: { liveStatus?: string; helpers?: boolean; jobs?: Jobs }) {
  const jobs = props.jobs ?? "all";
  const messages =
    jobs === "all"
      ? [request(), status(finished, 1, "I confirmed the date."), status(failed, 2, "I am opening the archive.")]
      : [request()];
  if (props.liveStatus || jobs !== "all")
    messages.push(
      handOff(working, 4),
      firstMessage(working, 4, "Sure, I'll check the revenue numbers against the ledger."),
      status(working, 5, props.liveStatus ?? "**Comparing the quarterly totals**"),
    );
  if (props.helpers) messages.push(helpers(working, 6, runningHelpers));
  const updates = [
    "I am checking the `spreadsheet`.",
    "**Checking the restart log**\n\n**Inspecting fake ACP models**",
  ];
  let revision = channel.revision;
  let cleanup = () => {};
  onCleanup(() => cleanup());

  return (
    <PrototypeApp
      options={{ channels: [{ channel, messages }] }}
      setup={(mock) => {
        mock.api.agent.readChannel = async () => ({
          channel: { ...channel, revision },
          messages: structuredClone(messages),
          tasks: storyTasks(jobs),
          olderCursor: null,
          throughSequence: messages.length,
        });
        const update = () => {
          const next = updates.shift();
          if (!next) return;
          messages[3] = status(working, 3, next);
          mock.emitAgentEvent({ type: "channels-changed", channelId: channel.id, revision: ++revision });
        };
        window.addEventListener("story-subtask-status-update", update);
        cleanup = () => window.removeEventListener("story-subtask-status-update", update);
      }}
    />
  );
}

const meta = {
  title: "Conversation/Channel Sub-task Status",
  component: ChannelSubtaskStatus,
  parameters: { layout: "fullscreen" },
} satisfies Meta<typeof ChannelSubtaskStatus>;

export default meta;
type Story = StoryObj<typeof meta>;

export const InProgress: Story = {};

export const LiveStatus: Story = {
  args: { liveStatus: "**Checking the restart log**\n\n**Inspecting fake ACP models**", helpers: true },
};

export const OneJob: Story = {
  args: { jobs: "one", helpers: true },
};

export const TwoAgents: Story = {
  args: { jobs: "two-agents" },
};
