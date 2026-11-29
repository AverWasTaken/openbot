import { Button, IconButton, X } from "@openbot/ui";
import { For, Show } from "solid-js";
import type { AgentProfile } from "../../data";
import { useText } from "../../text";
import { AgentAvatar } from "../agents/AgentAvatar";
import { TaskMark } from "../conversation/TaskList";
import type { ChannelWorkCardModel, ChannelWorkGroup, ChannelWorkJob } from "./channel-work-card-model";

export interface ChannelWorkCardProps {
  model: ChannelWorkCardModel;
  agents: readonly AgentProfile[];
  onStop?: ((taskId: string) => void) | undefined;
  onCancel?: ((taskId: string) => void) | undefined;
}

export function ChannelWorkCard(props: ChannelWorkCardProps) {
  const { t } = useText();
  const agent = (id: string) => props.agents.find((candidate) => candidate.id === id);
  const groupTitle = (group: ChannelWorkGroup) =>
    group.handedOffBy ? t("channel.work.handedOffBy", { name: group.handedOffBy.name }) : t("channel.work.now");
  const counts = (group: ChannelWorkGroup) =>
    [
      group.working > 0 ? t("channel.work.working", { count: group.working }) : null,
      group.waiting > 0 ? t("channel.work.waiting", { count: group.waiting }) : null,
    ].filter((part): part is string => part !== null);
  const jobMeta = (job: ChannelWorkJob) =>
    [
      job.state === "failed" ? t("channel.work.stateFailed") : t("channel.work.stateWorking"),
      job.minutes === undefined ? null : t("channel.work.minutes", { count: job.minutes }),
      job.progress ? t("channel.work.progress", job.progress) : null,
    ].filter((part): part is string => part !== null);
  const waitText = (job: ChannelWorkJob, name: string) => {
    const reason = job.waitReason;
    if (reason?.kind === "after-job") return t("channel.work.afterJob", { name, title: reason.title });
    if (reason?.kind === "other-channel") return t("channel.work.otherChannel", { name, channel: reason.channel });
    if (reason?.kind === "channel-full") return t("channel.work.channelFull");
    return t("channel.work.free", { name });
  };
  return (
    <section class="task-list awaiting-replies channel-work-card" data-open="">
      <For each={props.model.groups}>
        {(group) => (
          <div class="channel-work-group">
            <header class="channel-work-group-header">
              <span class="channel-work-group-title">{groupTitle(group)}</span>
              <For each={counts(group)}>{(part) => <span class="channel-work-dot">{part}</span>}</For>
              <Show when={group.handedOffBy}>
                <span class="channel-work-group-done">
                  {t("channel.work.done", { done: group.done, total: group.total })}
                </span>
              </Show>
            </header>
            <For each={group.agents}>
              {(member) => (
                <div class="channel-work-agent">
                  <div class="channel-work-agent-line">
                    <AgentAvatar
                      agent={agent(member.agentId)}
                      seed={agent(member.agentId) ? undefined : member.agentId}
                      class="awaiting-replies-avatar"
                    />
                    <span class="channel-work-agent-name">{member.name}</span>
                    <Show when={member.waiting.length > 0}>
                      <span class="channel-work-dot">{t("channel.work.oneAtATime")}</span>
                    </Show>
                  </div>
                  <For each={member.jobs}>
                    {(job) => (
                      <Show
                        when={job.state !== "done"}
                        fallback={
                          <p class="channel-work-done" title={job.full}>
                            <TaskMark state="done" />
                            <span class="channel-work-title">{job.title}</span>
                            <Show when={job.minutes !== undefined}>
                              <span class="channel-work-dot">
                                {t("channel.work.minutes", { count: job.minutes ?? 0 })}
                              </span>
                            </Show>
                          </p>
                        }
                      >
                        <article class="channel-work-job" data-state={job.state} title={job.full}>
                          <div class="channel-work-job-line">
                            <TaskMark state={job.state === "failed" ? "failed" : "active"} />
                            <span class="channel-work-title">{job.title}</span>
                            <span class="channel-work-meta">{jobMeta(job).join(" · ")}</span>
                            <Show when={job.state === "working" && props.onStop}>
                              {(stop) => (
                                <Button
                                  size="xs"
                                  variant="secondary"
                                  class="channel-work-stop"
                                  aria-label={`${t("channel.work.stop")} ${job.title}`}
                                  onClick={() => stop()(job.taskId)}
                                >
                                  {t("channel.work.stop")}
                                </Button>
                              )}
                            </Show>
                          </div>
                          <Show when={job.state === "failed" ? job.reason : job.status}>
                            {(line) => <p class="channel-work-status">{line()}</p>}
                          </Show>
                          <Show when={job.helpers}>
                            {(helpers) => (
                              <p class="channel-work-helpers" title={helpers().titles.join("\n")}>
                                <span class="channel-work-helpers-count">
                                  {helpers().running
                                    ? t("channel.work.helpersWorking", { count: helpers().count })
                                    : t("channel.work.helpers", { count: helpers().count })}
                                </span>
                                <span class="channel-work-dot">{helpers().titles.join(", ")}</span>
                              </p>
                            )}
                          </Show>
                          <For each={job.notes}>
                            {(note) => (
                              <p class="channel-work-note">
                                <span class="channel-work-note-from">
                                  {t("channel.work.note", { name: note.from })}
                                </span>
                                <span class="channel-work-dot">{t("channel.work.noteText", { text: note.text })}</span>
                                <span class="channel-work-dot">
                                  {note.read ? t("channel.work.noteRead") : t("channel.work.noteNext")}
                                </span>
                              </p>
                            )}
                          </For>
                        </article>
                      </Show>
                    )}
                  </For>
                  <Show when={member.waiting.length > 0}>
                    <p class="channel-work-waiting-label">{t("channel.work.waitingFor", { name: member.name })}</p>
                    <ol class="channel-work-waiting">
                      <For each={member.waiting}>
                        {(job) => (
                          <li class="channel-work-waiting-item" title={job.full}>
                            <span class="channel-work-title">{job.title}</span>
                            <span class="channel-work-dot">{waitText(job, member.name)}</span>
                            <Show when={props.onCancel}>
                              {(cancel) => (
                                <IconButton
                                  class="channel-work-cancel"
                                  label={`${t("channel.work.cancel")} ${job.title}`}
                                  variant="ghost"
                                  size="icon-xs"
                                  onClick={() => cancel()(job.taskId)}
                                >
                                  <X aria-hidden="true" />
                                </IconButton>
                              )}
                            </Show>
                          </li>
                        )}
                      </For>
                    </ol>
                  </Show>
                </div>
              )}
            </For>
          </div>
        )}
      </For>
    </section>
  );
}
