import type { ChannelPage } from "@openbot/contracts/ipc";

export const NEWEST_HOST_PAGE = Number.MAX_SAFE_INTEGER;

function sentChannelMessageId(
  page: ChannelPage,
  sequenceBefore: number,
  text: string,
  isOwnSender: (memberId: string) => boolean,
): string | null {
  const own = page.messages.filter(
    (entry) => entry.sequence > sequenceBefore && entry.author.kind === "member" && isOwnSender(entry.author.id),
  );
  return (own.find((entry) => entry.message.text === text) ?? own[0])?.id ?? null;
}

export async function confirmedChannelMessageId(
  after: ChannelPage,
  sequenceBefore: number,
  text: string,
  isOwnSender: (memberId: string) => boolean,
  readHost: () => Promise<ChannelPage>,
): Promise<string | null> {
  const shown = sentChannelMessageId(after, sequenceBefore, text, isOwnSender);
  if (shown) return shown;
  const host = await readHost().catch(() => null);
  return host ? sentChannelMessageId(host, sequenceBefore, text, isOwnSender) : null;
}
