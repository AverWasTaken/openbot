import { CHANNEL_ASSIGNMENT_LIMIT_ERROR } from "@openbot/contracts/ipc";
import { matchingSourceKeys } from "@openbot/i18n";
import { ChannelWorkCard } from "@openbot/ui/features/channels/ChannelWorkCard";
import { ComposerStackCard } from "@openbot/ui/features/conversation/ComposerStackCard";
import { useText } from "@openbot/ui/text";
import { createMemo, createSignal, onCleanup } from "solid-js";
import { stoppedChannelTasks } from "./channel-conversation-rows";
import { channelWorkCard } from "./channel-work-card";
import { useChannels } from "./channels-context";

const CLOCK_MS = 30_000;

export function ChannelWorkCardView(props: { channelId: string }) {
  const channels = useChannels();
  const { t, format, sourceText } = useText();
  const [now, setNow] = createSignal(Date.now());
  const clock = window.setInterval(() => setNow(Date.now()), CLOCK_MS);
  onCleanup(() => window.clearInterval(clock));
  const name = (id: string | null) =>
    channels.agents().find((agent) => agent.id === id)?.name ?? t("chat.activity.agentFallback");
  const stoppedReason = (error: string | null, runAgentIds: readonly string[]) => {
    if (error && matchingSourceKeys(error).includes("error.backend.channelTaskStopped"))
      return t("channel.work.stoppedByYou");
    if (error !== CHANNEL_ASSIGNMENT_LIMIT_ERROR) return error ? sourceText(error) : null;
    const names = runAgentIds.map((agentId) => name(agentId));
    return names.length > 1
      ? t("channel.stoppedTask.assignmentLoop", { names: format.list(names) })
      : t("channel.stoppedTask.assignmentLoopMembers");
  };
  const page = () => {
    const current = channels.state.page;
    return current?.channel.id === props.channelId && !current.channel.archived ? current : null;
  };
  const model = createMemo(() => {
    const current = page();
    if (!current) return null;
    const stopped = stoppedChannelTasks(current).map((task) => ({
      task,
      reason: stoppedReason(task.error, task.runAgentIds),
    }));
    const card = channelWorkCard(current, name, now(), stopped);
    return card.groups.length > 0 ? card : null;
  });
  const command = (type: "stop" | "cancel" | "resume" | "reassign", taskId: string, recipientAgentId: string | null) =>
    void channels.command({
      type,
      operationId: crypto.randomUUID(),
      channelId: props.channelId,
      taskId,
      recipientAgentId,
    });
  return (
    <ComposerStackCard when={model()}>
      {(card) => (
        <ChannelWorkCard
          model={card()}
          agents={channels.agents()}
          members={(page()?.channel.members ?? []).map((member) => ({
            agentId: member.agentId,
            name: name(member.agentId),
          }))}
          onStop={(taskId) => command("stop", taskId, null)}
          onCancel={(taskId) => command(channels.taskCancelSupported() ? "cancel" : "stop", taskId, null)}
          onResume={(taskId, recipientAgentId) =>
            command(recipientAgentId ? "reassign" : "resume", taskId, recipientAgentId)
          }
        />
      )}
    </ComposerStackCard>
  );
}
