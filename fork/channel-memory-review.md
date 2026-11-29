# Channel memory review (fork)

`src/backend/channel-memory-review.ts` keeps the memories of each channel current, as the agent
memory review does for agent chats. Brief: `openbot-fork/briefs/004-automatic-channel-memory.md`.

## When it runs

- A channel change (the `changed` hook of `ChannelService`) starts a check 5 s later.
- It counts the new messages after its cursor: the people's messages and the members' answers.
  It does not count thinking, folded commentary, coordinator lines or old revisions.
- It reviews when the count reaches the Memory review setting (10, 20 or 40; default 20), or after
  15 min without a change when at least 3 messages are new. Off stops it.
- One review at a time for all channels, and only when a spare background slot is free.
- The cursor of each channel is in `channel-memory-review-cursors.json` in the user data folder.
  A channel with no cursor starts from its newest 200 messages.

## What it does

- The lead's provider writes the answer with the cheaper background model (`ChannelTextModel`
  with `background` true), with the other members as fallbacks.
- The prompt has the channel name, title and instructions, the members, every memory, and the new
  messages (at most 2,000 characters each, 40,000 in total, newest first). All text is redacted.
- It adds, updates and forgets channel memories:
  - It never changes an entry that a person wrote (`origin` manual).
  - It does not change an entry that a member saved during the reviewed messages.
  - It forgets only its own entries (`sourceTurnId` starts with `channel-memory-review-`).
  - Its own entries are at most 20 of the 32. When the list is full, it skips additions.
- A member's or a person's save into a full list removes the oldest review entry first
  (`makeRoomForMemberMemory`), so a member's save does not fail because of the review.
- When it changed something, the channel gets a memory-changes line from the coordinator.

No database or protocol change: it uses the channel memory table, the entry shape and the
message shape as they are. `Keep memories in this channel` does not change it.

Test: `scripts/fork-e2e/channel-memory-review-e2e.ts` (GitHub `Fork E2E scripts` job).
