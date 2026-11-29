import { ChannelWorkCard } from "@openbot/ui/features/channels/ChannelWorkCard";
import { ComposerStackCard } from "@openbot/ui/features/conversation/ComposerStackCard";
import { useText } from "@openbot/ui/text";
import { createMemo, createSignal, onCleanup } from "solid-js";
import { channelWorkCard } from "./channel-work-card";
import { useChannels } from "./channels-context";

const CLOCK_MS = 30_000;

export function ChannelWorkCardView(props: { channelId: string }) {
  const channels = useChannels();
  const { t } = useText();
  const [now, setNow] = createSignal(Date.now());
  const clock = window.setInterval(() => setNow(Date.now()), CLOCK_MS);
  onCleanup(() => window.clearInterval(clock));
  const name = (id: string | null) =>
    channels.agents().find((agent) => agent.id === id)?.name ?? t("chat.activity.agentFallback");
  const model = createMemo(() => {
    const page = channels.state.page;
    if (page?.channel.id !== props.channelId || page.channel.archived) return null;
    const card = channelWorkCard(page, name, now());
    return card.groups.length > 0 ? card : null;
  });
  const command = (type: "stop" | "cancel", taskId: string) =>
    void channels.command({
      type,
      operationId: crypto.randomUUID(),
      channelId: props.channelId,
      taskId,
      recipientAgentId: null,
    });
  return (
    <ComposerStackCard when={model()}>
      {(card) => (
        <ChannelWorkCard
          model={card()}
          agents={channels.agents()}
          onStop={(taskId) => command("stop", taskId)}
          onCancel={(taskId) => command(channels.taskCancelSupported() ? "cancel" : "stop", taskId)}
        />
      )}
    </ComposerStackCard>
  );
}
