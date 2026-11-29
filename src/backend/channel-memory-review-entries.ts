import type { ChannelMemory } from "@openbot/contracts/ipc";

export const CHANNEL_MEMORY_REVIEW_TURN_PREFIX = "channel-memory-review-";
export const CHANNEL_MEMORY_REVIEW_ENTRY_CAP = 20;

export type ChannelMemoryOwner = "person" | "member" | "review";

interface ChannelMemoryRoom {
  count(channelId: string): number;
  limit(): number;
  list(channelId: string): Pick<ChannelMemory, "id" | "origin" | "sourceTurnId" | "updatedAt">[];
  delete(channelId: string, memoryId: string): boolean;
}

export function channelMemoryOwner(memory: Pick<ChannelMemory, "origin" | "sourceTurnId">): ChannelMemoryOwner {
  if (memory.origin !== "automatic") return "person";
  return memory.sourceTurnId?.startsWith(CHANNEL_MEMORY_REVIEW_TURN_PREFIX) ? "review" : "member";
}

export function makeRoomForMemberMemory(store: ChannelMemoryRoom, channelId: string): void {
  if (store.count(channelId) < store.limit()) return;
  const oldest = store
    .list(channelId)
    .filter((memory) => channelMemoryOwner(memory) === "review")
    .sort((left, right) => left.updatedAt.localeCompare(right.updatedAt))[0];
  if (oldest) store.delete(channelId, oldest.id);
}
