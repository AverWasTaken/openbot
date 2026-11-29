import { chatTagReferences, leadingAddress } from "@openbot/contracts/chat-tag-references";
import { type ChannelMessage, type ChannelTask, channelRoutingConversationEvent } from "@openbot/contracts/ipc";
import { markdownPreviewText } from "@openbot/contracts/markdown-preview-text";
import type { AgentStep } from "@openbot/ui/features/conversation/AgentSteps";
import { currentText } from "@openbot/ui/text";
import { newestStatusTitle } from "./channel-subtask-rows";

const TASK_HOVER_CHARACTERS = 500;

export interface ChannelWorkerTask {
  title: string;
  full: string;
}

export function withoutPingedAssignments(entries: readonly ChannelMessage[], tasks: readonly ChannelTask[]) {
  const tasksById = new Map(tasks.map((task) => [task.id, task]));
  const messagesById = new Map(entries.map((entry) => [entry.id, entry]));
  return entries.filter((entry) => !pingedAssignment(entry, messagesById, tasksById));
}

function pingedAssignment(
  entry: ChannelMessage,
  messagesById: ReadonlyMap<string, ChannelMessage>,
  tasksById: ReadonlyMap<string, ChannelTask>,
): boolean {
  const routing = channelRoutingConversationEvent(entry.message);
  if (routing?.action !== "assigned" || !entry.taskId) return false;
  const task = tasksById.get(entry.taskId);
  const request = task ? messagesById.get(task.requestMessageId) : undefined;
  if (request?.author.kind !== "member") return false;
  return chatTagReferences(request.message.text).some(
    (reference) => reference.kind === "agent" && reference.id === routing.agentId,
  );
}

export function channelWorkerTask(tasks: readonly ChannelTask[], agentId: string): ChannelWorkerTask | undefined {
  const task = tasks.findLast((item) => item.state === "running" && item.ownerAgentId === agentId);
  if (!task) return undefined;
  const text = task.instruction.slice(leadingAddress(task.instruction).end).trim();
  const firstLine = text.split("\n").find((line) => line.trim()) ?? "";
  const title = markdownPreviewText(firstLine).trim();
  if (!title) return undefined;
  const full = markdownPreviewText(text).trim();
  return {
    title,
    full: full.length > TASK_HOVER_CHARACTERS ? `${full.slice(0, TASK_HOVER_CHARACTERS)}…` : full,
  };
}

export function channelWorkerStatus(steps: readonly AgentStep[] | undefined): string | undefined {
  const step = steps?.findLast((item) => item.kind === "thinking" || item.kind === "progress");
  if (!step || (step.kind !== "thinking" && step.kind !== "progress")) return undefined;
  const text = step.kind === "thinking" ? step.text : currentText().sourceText(step.text);
  const status = markdownPreviewText(newestStatusTitle(text) ?? "").trim();
  return status || undefined;
}
