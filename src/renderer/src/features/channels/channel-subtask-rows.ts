import type { ChannelTask } from "@openbot/contracts/ipc";

export function subtaskRowTaskIds(tasks: readonly ChannelTask[]): ReadonlySet<string> {
  const waiting = new Set(tasks.filter((task) => task.state === "waiting").map((task) => task.id));
  return new Set(
    tasks.filter((task) => task.parentTaskId !== null && waiting.has(task.parentTaskId)).map((task) => task.id),
  );
}

export function newestStatusTitle(status: string | undefined): string | undefined {
  return status?.split(/\n\s*\n/u).findLast((paragraph) => paragraph.trim()) ?? status;
}
