import { leadingAddress } from "@openbot/contracts/chat-tag-references";
import { isNarrationItemId } from "@openbot/contracts/conversation-narration";
import {
  type ChannelMessage,
  type ChannelPage,
  type ChannelTask,
  type ChannelTaskWait,
  CONVERSATION_SUBAGENTS_ITEM_TYPE,
} from "@openbot/contracts/ipc";
import { markdownPreviewText } from "@openbot/contracts/markdown-preview-text";
import type {
  ChannelWorkAgent,
  ChannelWorkCardModel,
  ChannelWorkGroup,
  ChannelWorkJob,
  ChannelWorkWaitReason,
} from "@openbot/ui/features/channels/channel-work-card-model";
import { newestStatusTitle } from "./channel-subtask-rows";

const NOTE_PREFIX = "channel-reply-";
const RESULT_PREFIX = "channel-result-";
const TITLE_CHARACTERS = 60;
const NOTE_CHARACTERS = 80;
const HOVER_CHARACTERS = 500;
const GREETING = /^(?:hey|hi|hello|ok|okay)\b[^,:\n]{0,40}[,:]\s*/iu;
const CLAUSE_END = /[.,:;!?\n]|\s[—–-]\s/u;

type AgentName = (agentId: string | null) => string;

interface PageIndex {
  page: Pick<ChannelPage, "messages" | "tasks" | "waits">;
  tasks: Map<string, ChannelTask>;
  messages: Map<string, ChannelMessage>;
  byTask: Map<string, ChannelMessage[]>;
  firstMessages: ReadonlySet<string>;
  name: AgentName;
}

export function isChannelNote(task: ChannelTask): boolean {
  return task.requestMessageId.startsWith(NOTE_PREFIX);
}

export function channelJobTitle(instruction: string): string {
  const text = instruction.slice(leadingAddress(instruction).end).trim();
  const firstLine = markdownPreviewText(text.split("\n").find((line) => line.trim()) ?? "").trim();
  if (text.includes("\n") && firstLine.length > 0 && firstLine.length <= TITLE_CHARACTERS) return firstLine;
  const plain = markdownPreviewText(text).replace(GREETING, "").trim();
  const clause = plain.split(CLAUSE_END)[0]?.trim() || plain;
  const title = clause.length > TITLE_CHARACTERS ? `${clause.slice(0, TITLE_CHARACTERS - 1).trimEnd()}…` : clause;
  return title.charAt(0).toLocaleUpperCase() + title.slice(1);
}

export interface ChannelStoppedJob {
  task: ChannelTask;
  reason: string | null;
}

export function channelWorkCard(
  page: Pick<ChannelPage, "messages" | "tasks" | "waits">,
  name: AgentName,
  now = Date.now(),
  stopped: readonly ChannelStoppedJob[] = [],
): ChannelWorkCardModel {
  const index = indexPage(page, name);
  const notes = new Map<string, ChannelTask[]>();
  for (const task of page.tasks) {
    if (!isChannelNote(task) || task.state === "cancelled") continue;
    const job = noteJob(task, index);
    if (job && (job.state === "running" || job.state === "waiting" || job.state === "queued"))
      notes.set(job.id, [...(notes.get(job.id) ?? []), task]);
  }
  const attached = new Set([...notes.values()].flat().map((task) => task.id));
  const stoppedIds = new Set(stopped.map((item) => item.task.id));
  const groups = new Map<string, { handedOffBy: string | null; jobs: ChannelWorkJob[] }>();
  const add = (handedOffBy: string | null, job: ChannelWorkJob) => {
    const key = handedOffBy ?? "";
    const group = groups.get(key) ?? { handedOffBy, jobs: [] };
    group.jobs.push(job);
    groups.set(key, group);
  };
  for (const { task, reason } of stopped) {
    if (!task.ownerAgentId) continue;
    const job = workJob({ ...task, state: task.state === "failed" ? "failed" : "paused" }, index, [], now);
    if (!job) continue;
    const parent = task.parentTaskId ? index.tasks.get(task.parentTaskId) : undefined;
    add(parent?.ownerAgentId ?? null, {
      ...job,
      resumable: true,
      ...(reason ? { reason } : {}),
    });
  }
  for (const task of page.tasks) {
    if (attached.has(task.id) || stoppedIds.has(task.id) || !task.ownerAgentId || task.state === "paused") continue;
    const handedOffBy = handOffAgent(task, index);
    if (handedOffBy === undefined) continue;
    const job = workJob(task, index, notes.get(task.id) ?? [], now);
    if (job) add(handedOffBy, job);
  }
  return { groups: [...groups.values()].map((group) => workGroup(group.handedOffBy, group.jobs, index)) };
}

export function channelCardTaskIds(page: Pick<ChannelPage, "messages" | "tasks" | "waits">): ReadonlySet<string> {
  const index = indexPage(page, () => "");
  return new Set(
    page.tasks
      .filter(
        (task) =>
          task.ownerAgentId &&
          task.state !== "paused" &&
          handOffAgent(task, index) !== undefined &&
          jobState(task.state) !== null,
      )
      .map((task) => task.id),
  );
}

export function isChannelHelpersEntry(entry: ChannelMessage): boolean {
  return entry.message.itemType === CONVERSATION_SUBAGENTS_ITEM_TYPE;
}

export function withoutHelpers(entries: readonly ChannelMessage[]) {
  return entries.filter((entry) => !isChannelHelpersEntry(entry));
}

export function channelJobTag(task: ChannelTask | undefined): string | undefined {
  if (!task || task.parentTaskId === null || isChannelNote(task)) return undefined;
  return channelJobTitle(task.instruction);
}

export function channelFirstMessages(page: Pick<ChannelPage, "messages" | "tasks">): ReadonlySet<string> {
  const tasks = new Map(page.tasks.map((task) => [task.id, task]));
  const first = new Set<string>();
  const seen = new Set<string>();
  for (const entry of page.messages) {
    if (!entry.taskId || seen.has(entry.taskId) || !isNarration(entry)) continue;
    seen.add(entry.taskId);
    const task = tasks.get(entry.taskId);
    if (task && !isChannelNote(task) && !sharedRequest(task, page.tasks) && entry.message.text.trim())
      first.add(entry.id);
  }
  return first;
}

function isNarration(entry: ChannelMessage): boolean {
  return (
    entry.author.kind === "agent" &&
    !entry.superseded &&
    entry.message.author === "assistant" &&
    entry.message.itemType === "commentary" &&
    isNarrationItemId(entry.id, "codex")
  );
}

function sharedRequest(task: ChannelTask, tasks: readonly ChannelTask[]): boolean {
  return (
    task.parentTaskId === null &&
    tasks.some(
      (other) =>
        other.id !== task.id &&
        other.parentTaskId === null &&
        other.requestMessageId === task.requestMessageId &&
        other.ownerAgentId !== task.ownerAgentId,
    )
  );
}

export function channelProgressInCard(page: Pick<ChannelPage, "messages" | "tasks">): ReadonlySet<string> {
  const tasks = new Map(page.tasks.map((task) => [task.id, task]));
  const firstMessages = channelFirstMessages(page);
  const hidden = new Set<string>();
  const lines = new Map<string, ChannelMessage[]>();
  const answered = new Set<string>();
  for (const entry of page.messages) {
    if (!entry.taskId) continue;
    if (entry.id.startsWith(RESULT_PREFIX) || finalAnswer(entry)) answered.add(entry.taskId);
    if (entry.message.itemType === "commentary" && !entry.superseded && !firstMessages.has(entry.id))
      lines.set(entry.taskId, [...(lines.get(entry.taskId) ?? []), entry]);
  }
  for (const [taskId, entries] of lines) {
    const task = tasks.get(taskId);
    if (!task || isChannelNote(task)) continue;
    const ended = task.state === "completed" || task.state === "failed" || task.state === "cancelled";
    const keepLast = ended && !answered.has(taskId);
    for (const entry of keepLast ? entries.slice(0, -1) : entries) hidden.add(entry.id);
  }
  return hidden;
}

function finalAnswer({ author, superseded, message }: ChannelMessage): boolean {
  return (
    author.kind === "agent" &&
    !superseded &&
    message.author === "assistant" &&
    message.status === "completed" &&
    message.itemType !== "commentary" &&
    message.itemType !== "plan" &&
    message.itemType !== CONVERSATION_SUBAGENTS_ITEM_TYPE &&
    message.text.trim().length > 0
  );
}

function indexPage(page: Pick<ChannelPage, "messages" | "tasks" | "waits">, name: AgentName): PageIndex {
  const byTask = new Map<string, ChannelMessage[]>();
  for (const entry of page.messages)
    if (entry.taskId) byTask.set(entry.taskId, [...(byTask.get(entry.taskId) ?? []), entry]);
  return {
    page,
    tasks: new Map(page.tasks.map((task) => [task.id, task])),
    messages: new Map(page.messages.map((entry) => [entry.id, entry])),
    byTask,
    firstMessages: channelFirstMessages(page),
    name,
  };
}

function noteJob(note: ChannelTask, index: PageIndex): ChannelTask | undefined {
  const reply = index.messages.get(note.requestMessageId);
  const answered = reply?.message.replyToMessageId ? index.messages.get(reply.message.replyToMessageId) : undefined;
  const job = answered?.taskId ? index.tasks.get(answered.taskId) : undefined;
  return job && job.ownerAgentId === note.ownerAgentId && !isChannelNote(job) ? job : undefined;
}

function handOffAgent(task: ChannelTask, index: PageIndex): string | null | undefined {
  if (task.parentTaskId === null) return task.state === "running" ? null : undefined;
  const parent = index.tasks.get(task.parentTaskId);
  if (parent?.state !== "waiting" || !parent.ownerAgentId) return undefined;
  if (task.state === "completed" && parent.seenDependencies?.includes(task.id)) return undefined;
  return parent.ownerAgentId;
}

function workJob(task: ChannelTask, index: PageIndex, notes: ChannelTask[], now: number): ChannelWorkJob | null {
  const state = jobState(task.state);
  if (!state) return null;
  const entries = index.byTask.get(task.id) ?? [];
  const since =
    handOffTime(task, index) ??
    index.messages.get(task.requestMessageId)?.message.createdAt ??
    entries[0]?.message.createdAt;
  const minutes = jobMinutes(state, since, entries.at(-1)?.message.createdAt, now);
  const full = markdownPreviewText(task.instruction.slice(leadingAddress(task.instruction).end)).trim();
  const plan = entries.findLast((entry) => entry.message.plan)?.message.plan;
  const helpers = entries.findLast((entry) => entry.message.subagents?.length)?.message.subagents ?? [];
  const runningHelpers = helpers.filter((helper) => helper.status === "running");
  return {
    taskId: task.id,
    agentId: task.ownerAgentId ?? "",
    title: channelJobTitle(task.instruction),
    full: full.length > HOVER_CHARACTERS ? `${full.slice(0, HOVER_CHARACTERS)}…` : full,
    state,
    ...(state === "working" ? statusOf(entries.filter((entry) => !index.firstMessages.has(entry.id))) : {}),
    ...(state === "failed" && task.error ? { reason: task.error } : {}),
    ...(minutes === undefined ? {} : { minutes }),
    ...(plan && plan.steps.length > 0
      ? {
          progress: {
            done: plan.steps.filter((step) => step.status === "completed").length,
            total: plan.steps.length,
          },
        }
      : {}),
    ...(helpers.length > 0
      ? {
          helpers: {
            count: helpers.length,
            running: runningHelpers.length,
            ...(runningHelpers[0] ? { current: runningHelpers[0].title } : {}),
            titles: helpers.map((helper) => helper.title),
          },
        }
      : {}),
    notes: notes.map((note) => {
      const reply = index.messages.get(note.requestMessageId);
      const text = markdownPreviewText(reply?.message.text ?? note.instruction).trim();
      return {
        taskId: note.id,
        from: reply ? reply.author.name : index.name(null),
        text: text.length > NOTE_CHARACTERS ? `${text.slice(0, NOTE_CHARACTERS - 1).trimEnd()}…` : text,
        read: note.state === "completed",
      };
    }),
  };
}

function jobMinutes(
  state: ChannelWorkJob["state"],
  since: string | undefined,
  endedAt: string | undefined,
  now: number,
): number | undefined {
  if (!since || state === "waiting") return undefined;
  const start = Date.parse(since);
  if (state === "working") return Math.max(0, Math.floor((now - start) / 60_000));
  const end = endedAt ? Date.parse(endedAt) : Number.NaN;
  return end > start ? Math.floor((end - start) / 60_000) : undefined;
}

function statusOf(entries: readonly ChannelMessage[]): { status?: string } {
  const line = entries.findLast(
    (entry) => entry.message.itemType === "commentary" && !entry.superseded && entry.message.text.trim(),
  );
  const status = line ? markdownPreviewText(newestStatusTitle(line.message.text) ?? "").trim() : "";
  return status ? { status } : {};
}

function handOffTime(task: ChannelTask, index: PageIndex): string | undefined {
  if (task.parentTaskId === null) return index.messages.get(task.requestMessageId)?.message.createdAt;
  const instruction = task.instruction.trim();
  return (index.byTask.get(task.parentTaskId) ?? []).find(
    (entry) =>
      entry.author.kind === "agent" && instruction.length > 0 && entry.message.text.trim().endsWith(instruction),
  )?.message.createdAt;
}

function jobState(state: ChannelTask["state"]): ChannelWorkJob["state"] | null {
  if (state === "running" || state === "waiting") return "working";
  if (state === "queued") return "waiting";
  if (state === "completed") return "done";
  if (state === "failed") return "failed";
  if (state === "paused") return "stopped";
  return null;
}

function workGroup(handedOffBy: string | null, jobs: ChannelWorkJob[], index: PageIndex): ChannelWorkGroup {
  const agents = new Map<string, ChannelWorkJob[]>();
  for (const job of jobs) agents.set(job.agentId, [...(agents.get(job.agentId) ?? []), job]);
  return {
    handedOffBy: handedOffBy === null ? null : { id: handedOffBy, name: index.name(handedOffBy) },
    working: jobs.filter((job) => job.state === "working").length,
    waiting: jobs.filter((job) => job.state === "waiting").length,
    stopped: jobs.filter((job) => job.state === "stopped").length,
    done: jobs.filter((job) => job.state === "done").length,
    total: jobs.length,
    agents: [...agents].map(([agentId, own]) => workAgent(agentId, own, index)),
  };
}

function workAgent(agentId: string, jobs: ChannelWorkJob[], index: PageIndex): ChannelWorkAgent {
  const running = jobs.find((job) => job.state === "working");
  return {
    agentId,
    name: index.name(agentId),
    jobs: jobs.filter((job) => job.state !== "waiting"),
    waiting: jobs
      .filter((job) => job.state === "waiting")
      .map((job) => ({ ...job, waitReason: waitReason(job, running, index) })),
  };
}

function waitReason(job: ChannelWorkJob, running: ChannelWorkJob | undefined, index: PageIndex): ChannelWorkWaitReason {
  if (running) return { kind: "after-job", title: running.title };
  const wait: ChannelTaskWait | undefined = index.page.waits?.find((item) => item.taskId === job.taskId);
  if (wait?.reason === "agent-busy") return { kind: "other-channel", channel: wait.channelName };
  if (wait?.reason === "channel-full") return { kind: "channel-full" };
  return { kind: "free" };
}
