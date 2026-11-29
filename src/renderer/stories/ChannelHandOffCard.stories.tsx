import type { Channel, ChannelMessage, ChannelTask } from "@openbot/contracts/ipc";
import type { Meta, StoryObj } from "storybook-solidjs-vite";
import {
  CHANNEL_STORY_CHIEF as chief,
  CHANNEL_STORY_RESEARCH as research,
  CHANNEL_STORY_SALES as sales,
} from "./channel-story-support";
import { PrototypeApp } from "./prototype-support";

const channel: Channel = {
  id: "hand-off-review",
  name: "Hand-off review",
  title: "",
  instructions: "",
  members: [chief, research, sales].map(({ id }) => ({ agentId: id })),
  leadAgentId: chief.id,
  archived: false,
  revision: 1,
  createdAt: "2026-11-29T12:00:00Z",
};

const ago = (minutes: number) => new Date(Date.now() - minutes * 60_000).toISOString();
const names = new Map([chief, research, sales].map((agent) => [agent.id, agent.name]));

function task(
  id: string,
  state: ChannelTask["state"],
  ownerAgentId: string,
  instruction: string,
  parentTaskId: string | null,
  requestMessageId = "person-request",
): ChannelTask {
  return {
    id,
    channelId: channel.id,
    parentTaskId,
    rootTaskId: parentTaskId ?? id,
    ownerAgentId,
    requestMessageId,
    instruction,
    attachmentDraftIds: [],
    expectedResult: "",
    sourceMessageIds: [requestMessageId],
    dependencies: [],
    resources: [],
    state,
    revision: 0,
    assignmentCount: state === "queued" ? 0 : 1,
    error: null,
  };
}

const root = task("root", "waiting", chief.id, "Polish the quarterly report", null);
const design = task(
  "design",
  "running",
  research.id,
  "Design check of the report layout\nHey Research, please compare the new report layout with the brief in /home/team/briefs/report-layout.md and list concrete fixes. Check the charts, the table spacing and the dark theme. No coding.",
  root.id,
);
const timings = task(
  "timings",
  "queued",
  research.id,
  "Fix chart timings\nHey Research, after the design check: the chart animation runs twice on load. Find why and fix it in the chart component.",
  root.id,
);
const leads = task(
  "leads",
  "completed",
  sales.id,
  "Lead list by region\nHey Sales, list the open leads by region for the report appendix.",
  root.id,
);
const noteRoot = task("note-root", "waiting", chief.id, "Report follow-up", null, "person-follow-up");
const note = task(
  "note",
  "queued",
  research.id,
  "Use the colors from the brand page.",
  noteRoot.id,
  "channel-reply-note",
);

function entry(
  id: string,
  sequence: number,
  authorId: string,
  taskId: string | null,
  text: string,
  createdAt: string,
  extra: Partial<ChannelMessage["message"]> = {},
): ChannelMessage {
  const person = authorId === "person";
  return {
    id,
    channelId: channel.id,
    sequence,
    author: person
      ? { kind: "member", id: "person", name: "You" }
      : { kind: "agent", id: authorId, name: names.get(authorId) ?? "" },
    taskId,
    superseded: false,
    message: { id, author: person ? "user" : "system", text, createdAt, status: "completed", ...extra },
  };
}

const handOff = (id: string, sequence: number, job: ChannelTask, createdAt: string) =>
  entry(id, sequence, chief.id, root.id, `${names.get(job.ownerAgentId ?? "") ?? ""}: ${job.instruction}`, createdAt, {
    replyToMessageId: "person-request",
  });

const messages: ChannelMessage[] = [
  entry("person-request", 1, "person", root.id, "Can the team polish the quarterly report before Friday?", ago(30)),
  handOff("hand-off-leads", 2, leads, ago(29)),
  entry("leads-result", 3, sales.id, leads.id, "The lead list by region is in the appendix.", ago(12), {
    author: "assistant",
  }),
  handOff("hand-off-design", 4, design, ago(6)),
  handOff("hand-off-timings", 5, timings, ago(6)),
  entry("design-status", 6, research.id, design.id, "Comparing the table spacing with the brief.", ago(1), {
    author: "assistant",
    itemType: "commentary",
    turnId: "turn-design",
  }),
  entry("channel-reply-note", 7, chief.id, noteRoot.id, "Use the colors from the brand page.", ago(0), {
    author: "assistant",
    replyToMessageId: "design-status",
  }),
];

function ChannelHandOffCards() {
  return (
    <PrototypeApp
      options={{ channels: [{ channel, messages }] }}
      setup={(mock) => {
        mock.api.agent.readChannel = async () => ({
          channel,
          messages: structuredClone(messages),
          tasks: [root, design, timings, leads, noteRoot, note],
          olderCursor: null,
          throughSequence: messages.length,
        });
      }}
    />
  );
}

const meta = {
  title: "Conversation/Channel Hand-off Card",
  component: ChannelHandOffCards,
  parameters: { layout: "fullscreen" },
} satisfies Meta<typeof ChannelHandOffCards>;

export default meta;
type Story = StoryObj<typeof meta>;

export const HandOffs: Story = {};
