import { leadingAddress } from "@openbot/contracts/chat-tag-references";
import type { ChannelMessage, ChannelTask } from "@openbot/contracts/ipc";
import { markdownPreviewText } from "@openbot/contracts/markdown-preview-text";
import type {
  ChannelHandOffJob,
  ChannelHandOffModel,
  ChannelHandOffState,
} from "@openbot/ui/features/channels/channel-hand-off-model";
import { channelJobTitle, isChannelNote } from "./channel-work-card";

const MERGE_MS = 60_000;
const QUOTE_CHARACTERS = 100;
const NOTE_CHARACTERS = 80;
const GREETING = /^(?:hey|hi|hello|ok|okay)\b[^,:\n]{0,40}[,:]\s*/iu;
const LINK = /\[([^\]\n]+)\]\(([^)\s]+)\)|(?:^|\s)(\/[\w./-]+\.[A-Za-z0-9]{1,8})\b/gu;
const BARE_PATH = /(^|\s)\/(?:[\w.-]+\/)+([\w.-]+\.[A-Za-z0-9]{1,8})\b/gu;

type AgentName = (agentId: string) => string;

export interface ChannelHandOffs {
  models: ReadonlyMap<string, ChannelHandOffModel>;
  merged: ReadonlySet<string>;
}

export function channelHandOffs(
  entries: readonly ChannelMessage[],
  tasks: readonly ChannelTask[],
  name: AgentName,
  allEntries: readonly ChannelMessage[] = entries,
): ChannelHandOffs {
  const messages = new Map(entries.map((entry) => [entry.id, entry]));
  const byTask = new Map<string, ChannelMessage[]>();
  for (const entry of allEntries)
    if (entry.taskId) byTask.set(entry.taskId, [...(byTask.get(entry.taskId) ?? []), entry]);
  const models = new Map<string, ChannelHandOffModel>();
  const merged = new Set<string>();
  let open: { entry: ChannelMessage; jobs: ChannelHandOffJob[] } | null = null;
  for (const entry of entries) {
    const job = handOffTask(entry, tasks, name);
    if (!job) {
      const note = noteRow(entry, tasks, messages, name);
      if (note) models.set(entry.id, note);
      if (entry.message.itemType !== "commentary") open = null;
      continue;
    }
    const card = {
      taskId: job.id,
      agentId: job.ownerAgentId ?? "",
      agentName: recipientName(entry.message.text, job.instruction) || name(job.ownerAgentId ?? ""),
      ...jobText(job.instruction),
      state: handOffState(job, entry, tasks, byTask),
    };
    if (open && sameBatch(open.entry, entry)) {
      open.jobs.push(card);
      merged.add(entry.id);
      continue;
    }
    const request = requestQuote(entry, messages);
    open = { entry, jobs: [card] };
    models.set(entry.id, {
      kind: "hand-off",
      fromAgentId: entry.author.id,
      fromName: entry.author.name,
      ...(request ? { request } : {}),
      jobs: open.jobs,
    });
  }
  return { models, merged };
}

export function handOffTask(entry: ChannelMessage, tasks: readonly ChannelTask[], name: AgentName) {
  if (entry.author.kind !== "agent" || entry.message.author !== "system" || !entry.taskId) return undefined;
  const text = entry.message.text;
  const matches = tasks.filter((task) => {
    const instruction = task.instruction;
    if (task.parentTaskId !== entry.taskId || !task.ownerAgentId || !instruction.trim()) return false;
    if (!text.endsWith(`: ${instruction}`)) return false;
    return !text.slice(0, text.length - instruction.length - 2).includes("\n");
  });
  return matches.find((task) => text.startsWith(`${name(task.ownerAgentId ?? "")}: `)) ?? matches[0];
}

function recipientName(text: string, instruction: string): string {
  return text.slice(0, Math.max(0, text.length - instruction.length - 2)).trim();
}

function noteRow(
  entry: ChannelMessage,
  tasks: readonly ChannelTask[],
  messages: ReadonlyMap<string, ChannelMessage>,
  name: AgentName,
): ChannelHandOffModel | undefined {
  if (entry.author.kind !== "agent") return undefined;
  const note = tasks.find((task) => isChannelNote(task) && task.requestMessageId === entry.id && task.ownerAgentId);
  if (!note?.ownerAgentId) return undefined;
  const answered = entry.message.replyToMessageId ? messages.get(entry.message.replyToMessageId) : undefined;
  const job = answered?.taskId ? tasks.find((task) => task.id === answered.taskId) : undefined;
  const text = markdownPreviewText(entry.message.text).trim();
  return {
    kind: "note",
    fromAgentId: entry.author.id,
    fromName: entry.author.name,
    toAgentId: note.ownerAgentId,
    toName: name(note.ownerAgentId),
    ...(job && job.ownerAgentId === note.ownerAgentId ? { jobTitle: channelJobTitle(job.instruction) } : {}),
    text: text.length > NOTE_CHARACTERS ? `${text.slice(0, NOTE_CHARACTERS - 1).trimEnd()}…` : text,
  };
}

function jobText(instruction: string): Pick<ChannelHandOffJob, "title" | "preview" | "full" | "files"> {
  const full = instruction.slice(leadingAddress(instruction).end).trim();
  const title = channelJobTitle(instruction);
  const lines = full.split("\n");
  const firstLine = markdownPreviewText(lines.find((line) => line.trim()) ?? "").trim();
  const rest = firstLine === title ? lines.slice(lines.findIndex((line) => line.trim()) + 1).join("\n") : full;
  const plain = markdownPreviewText(rest.replace(BARE_PATH, "$1$2")).replace(GREETING, "").trim();
  const preview = plain.charAt(0).toLocaleUpperCase() + plain.slice(1);
  return { title, preview, full, files: fileLabels(full) };
}

function fileLabels(text: string): string[] {
  const labels = new Set<string>();
  for (const match of text.matchAll(LINK)) {
    const target = match[2] ?? match[3] ?? "";
    const label = match[1] ?? target.split("/").filter(Boolean).at(-1) ?? target;
    if (label) labels.add(label);
  }
  return [...labels];
}

function handOffState(
  job: ChannelTask,
  entry: ChannelMessage,
  tasks: readonly ChannelTask[],
  byTask: ReadonlyMap<string, ChannelMessage[]>,
): ChannelHandOffState {
  const since = entry.message.createdAt;
  if (job.state === "queued") {
    const running = tasks.find(
      (task) => task.ownerAgentId === job.ownerAgentId && (task.state === "running" || task.state === "waiting"),
    );
    return running ? { kind: "waiting", after: channelJobTitle(running.instruction) } : { kind: "waiting" };
  }
  if (job.state === "running" || job.state === "waiting") return { kind: "working", since };
  if (job.state === "completed") {
    const endedAt = byTask.get(job.id)?.at(-1)?.message.createdAt;
    return endedAt ? { kind: "done", since, endedAt } : { kind: "done", since };
  }
  if (job.state === "failed") return { kind: "failed" };
  return { kind: "stopped" };
}

function requestQuote(entry: ChannelMessage, messages: ReadonlyMap<string, ChannelMessage>): string | undefined {
  const request = entry.message.replyToMessageId ? messages.get(entry.message.replyToMessageId) : undefined;
  if (request?.author.kind !== "member") return undefined;
  const text = markdownPreviewText(request.message.text).replace(/\s+/gu, " ").trim();
  if (!text) return undefined;
  return text.length > QUOTE_CHARACTERS ? `${text.slice(0, QUOTE_CHARACTERS - 1).trimEnd()}…` : text;
}

function sameBatch(first: ChannelMessage, next: ChannelMessage): boolean {
  return (
    first.author.id === next.author.id &&
    first.message.replyToMessageId === next.message.replyToMessageId &&
    Math.abs(Date.parse(next.message.createdAt) - Date.parse(first.message.createdAt)) <= MERGE_MS
  );
}
