import { Button, buttonVariants, ChevronDown, CirclePause, DropdownMenu, IconButton, X } from "@openbot/ui";
import { createMemo, createSignal, createUniqueId, For, Show } from "solid-js";
import type { AgentProfile } from "../../data";
import { useText } from "../../text";
import { AgentAvatar } from "../agents/AgentAvatar";
import { TaskMark } from "../conversation/TaskList";
import type {
  ChannelWorkAgent,
  ChannelWorkCardModel,
  ChannelWorkGroup,
  ChannelWorkJob,
} from "./channel-work-card-model";
import { channelWorkLine } from "./channel-work-line";

type WorkMember = { agentId: string; name: string };
type ResumeTask = (taskId: string, recipientAgentId: string | null) => void;

export interface ChannelWorkCardProps {
  model: ChannelWorkCardModel;
  agents: readonly AgentProfile[];
  onStop?: ((taskId: string) => void) | undefined;
  onCancel?: ((taskId: string) => void) | undefined;
  members?: readonly WorkMember[] | undefined;
  onResume?: ResumeTask | undefined;
}

type AgentProps = ChannelWorkCardProps & { member: ChannelWorkAgent };
type JobProps = AgentProps & { job: ChannelWorkJob };

export function ChannelWorkCard(props: ChannelWorkCardProps) {
  const { t } = useText();
  const panelId = createUniqueId();
  const [open, setOpen] = createSignal(false);
  const groupTitle = (group: ChannelWorkGroup) => {
    if (group.handedOffBy) return t("channel.work.handedOffBy", { name: group.handedOffBy.name });
    return group.working > 0 || group.waiting > 0 ? t("channel.work.now") : t("channel.work.stoppedHeader");
  };
  const counts = (group: ChannelWorkGroup) =>
    [
      group.working > 0 ? t("channel.work.working", { count: group.working }) : null,
      group.waiting > 0 ? t("channel.work.waiting", { count: group.waiting }) : null,
      group.stopped > 0 ? t("channel.work.stoppedCount", { count: group.stopped }) : null,
    ].filter((part): part is string => part !== null);
  return (
    <section
      class="task-list awaiting-replies channel-work-card"
      data-open={open() ? "" : undefined}
      data-collapsed={open() ? undefined : ""}
    >
      <WorkLine {...props} open={open()} panelId={panelId} onToggle={() => setOpen((value) => !value)} />
      <Show when={open()}>
        <div class="channel-work-scroll" id={panelId}>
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
                <div class="channel-work-group-body">
                  <For each={group.agents}>{(member) => <AgentBlock {...props} member={member} />}</For>
                </div>
              </div>
            )}
          </For>
        </div>
      </Show>
    </section>
  );
}

function WorkLine(props: ChannelWorkCardProps & { open: boolean; panelId: string; onToggle: () => void }) {
  const { t, format } = useText();
  const summary = createMemo(() => channelWorkLine(props.model));
  const names = (agents: readonly ChannelWorkAgent[]) => format.list(agents.map((agent) => agent.name));
  const text = () => {
    const line = summary();
    const problem = line.problem;
    if (problem) {
      const name = line.agentOf(problem)?.name ?? "";
      return problem.state === "failed"
        ? t("channel.work.lineFailed", { name })
        : t("channel.work.lineStopped", { name });
    }
    if (line.working.length === 1) return t("channel.work.lineOne", { name: line.workingAgents[0]?.name ?? "" });
    if (line.working.length > 1) return t("channel.work.lineMany", { names: names(line.workingAgents) });
    if (line.waiting.length > 0) return t("channel.work.lineWaiting", { count: line.waiting.length });
    return t("channel.work.lineDone", { count: line.done });
  };
  const detail = () => {
    const line = summary();
    if (line.problem) return line.problem.title;
    const job = line.working.length === 1 ? line.working[0] : undefined;
    if (job)
      return job.minutes === undefined
        ? job.title
        : `${job.title} · ${t("channel.work.minutes", { count: job.minutes })}`;
    return line.working.length > 1 ? t("channel.work.lineJobs", { count: line.working.length }) : undefined;
  };
  const waiting = () => {
    const line = summary();
    return line.waiting.length > 0 && (line.working.length > 0 || line.problem)
      ? t("channel.work.waiting", { count: line.waiting.length })
      : undefined;
  };
  const stopJob = () => {
    const line = summary();
    return !line.problem && line.working.length === 1 ? line.working[0] : undefined;
  };
  const resumeJob = () => {
    const problem = summary().problem;
    return problem?.resumable ? problem : undefined;
  };
  return (
    <div class="channel-work-line" data-problem={summary().problem ? "" : undefined}>
      <Button
        variant="ghost"
        class="channel-work-line-main"
        aria-expanded={props.open ? "true" : "false"}
        aria-controls={props.panelId}
        onClick={() => props.onToggle()}
      >
        <span class="channel-work-line-avatars">
          <For each={summary().pictureAgents}>
            {(member) => {
              const profile = () => props.agents.find((candidate) => candidate.id === member.agentId);
              return (
                <AgentAvatar
                  agent={profile()}
                  seed={profile() ? undefined : member.agentId}
                  class="channel-work-line-avatar"
                />
              );
            }}
          </For>
        </span>
        <span class="channel-work-line-text">
          <span class="channel-work-line-who">{text()}</span>
          <Show when={detail()}>{(value) => <span class="channel-work-line-detail">{value()}</span>}</Show>
        </span>
        <Show when={waiting()}>{(value) => <span class="channel-work-line-waiting">{value()}</span>}</Show>
      </Button>
      <Show when={resumeJob() && props.onResume ? resumeJob() : undefined}>
        {(job) => (
          <Button size="xs" variant="ghost" onClick={() => props.onResume?.(job().taskId, null)}>
            {t("common.continue")}
          </Button>
        )}
      </Show>
      <Show when={stopJob() && props.onStop ? stopJob() : undefined}>
        {(job) => (
          <Button
            size="xs"
            variant="secondary"
            class="channel-work-stop"
            aria-label={`${t("channel.work.stop")} ${job().title}`}
            onClick={() => props.onStop?.(job().taskId)}
          >
            {t("channel.work.stop")}
          </Button>
        )}
      </Show>
      <IconButton
        class="channel-work-toggle"
        label={props.open ? t("channel.work.collapse") : t("channel.work.expand")}
        aria-expanded={props.open ? "true" : "false"}
        aria-controls={props.panelId}
        variant="ghost"
        size="icon-xs"
        onClick={() => props.onToggle()}
      >
        <ChevronDown aria-hidden="true" />
      </IconButton>
    </div>
  );
}

function AgentBlock(props: AgentProps) {
  const profile = () => props.agents.find((candidate) => candidate.id === props.member.agentId);
  return (
    <div class="channel-work-agent">
      <div class="channel-work-agent-line">
        <AgentAvatar
          agent={profile()}
          seed={profile() ? undefined : props.member.agentId}
          class="awaiting-replies-avatar"
        />
        <span class="channel-work-agent-name">{props.member.name}</span>
      </div>
      <For each={props.member.jobs}>
        {(job) => (
          <Show when={job.state !== "done"} fallback={<DoneLine job={job} />}>
            <JobBox {...props} job={job} />
          </Show>
        )}
      </For>
      <Show when={props.member.waiting.length > 0}>
        <WaitingList {...props} />
      </Show>
    </div>
  );
}

function DoneLine(props: { job: ChannelWorkJob }) {
  const { t } = useText();
  return (
    <p class="channel-work-done" title={props.job.full}>
      <TaskMark state="done" />
      <span class="channel-work-title">{props.job.title}</span>
      <Show when={props.job.minutes !== undefined}>
        <span class="channel-work-dot">{t("channel.work.minutes", { count: props.job.minutes ?? 0 })}</span>
      </Show>
    </p>
  );
}

function JobBox(props: JobProps) {
  const { t } = useText();
  const stopped = () => props.job.state === "stopped";
  const actions = () => (props.job.resumable ? props.onResume : undefined);
  const meta = () => {
    const job = props.job;
    if (job.state === "failed")
      return job.minutes === undefined
        ? t("channel.work.stateFailed")
        : t("channel.work.failedAfter", { count: job.minutes });
    if (job.state === "stopped") return job.reason ?? t("channel.work.stateStopped");
    return [
      t("channel.work.stateWorking"),
      job.minutes === undefined ? null : t("channel.work.minutes", { count: job.minutes }),
      job.progress ? t("channel.work.progress", job.progress) : null,
    ]
      .filter((part): part is string => part !== null)
      .join(" · ");
  };
  return (
    <article class="channel-work-job" data-state={props.job.state} title={props.job.full}>
      <div class="channel-work-job-line">
        <Show when={stopped()} fallback={<TaskMark state={props.job.state === "failed" ? "failed" : "active"} />}>
          <CirclePause class="channel-work-pause" aria-hidden="true" />
        </Show>
        <span class="channel-work-title">{props.job.title}</span>
        <span class="channel-work-meta">{meta()}</span>
        <Show when={stopped() && actions()}>{(resume) => <StoppedActions {...props} resume={resume()} />}</Show>
        <Show when={props.job.state === "working" && props.onStop}>
          {(stop) => (
            <Button
              size="xs"
              variant="secondary"
              class="channel-work-stop"
              aria-label={`${t("channel.work.stop")} ${props.job.title}`}
              onClick={() => stop()(props.job.taskId)}
            >
              {t("channel.work.stop")}
            </Button>
          )}
        </Show>
      </div>
      <Show when={props.job.state === "failed" ? props.job.reason : stopped() ? undefined : props.job.status}>
        {(line) => <p class="channel-work-status">{line()}</p>}
      </Show>
      <Show when={props.job.helpers}>
        {(helpers) => (
          <p class="channel-work-helpers" title={helpers().titles.join("\n")}>
            <span class="channel-work-helpers-count">{t("channel.work.helpers", { count: helpers().count })}</span>
            <span class="channel-work-dot">
              {helpers().running > 0
                ? t("channel.work.helpersWorking", { count: helpers().running })
                : t("channel.work.helpersDone")}
            </span>
            <Show when={helpers().current}>
              {(current) => <span class="channel-work-dot channel-helpers-current">{current()}</span>}
            </Show>
          </p>
        )}
      </Show>
      <For each={props.job.notes}>
        {(note) => (
          <p class="channel-work-note">
            <span class="channel-work-note-from">{t("channel.work.note", { name: note.from })}</span>
            <span class="channel-work-dot">{t("channel.work.noteText", { text: note.text })}</span>
            <span class="channel-work-dot">{note.read ? t("channel.work.noteRead") : t("channel.work.noteNext")}</span>
          </p>
        )}
      </For>
      <Show when={!stopped() && actions()}>{(resume) => <StoppedActions {...props} resume={resume()} />}</Show>
    </article>
  );
}

function StoppedActions(props: JobProps & { resume: ResumeTask }) {
  const { t } = useText();
  const others = () => (props.members ?? []).filter((member) => member.agentId !== props.job.agentId);
  const canContinue = () => !props.members || props.members.some((member) => member.agentId === props.job.agentId);
  return (
    <div class="channel-work-actions">
      <Show when={canContinue()}>
        <Button size="xs" variant="ghost" onClick={() => props.resume(props.job.taskId, null)}>
          {t("common.continue")}
        </Button>
      </Show>
      <Show when={others().length > 0}>
        <DropdownMenu.Root placement="top-start">
          <DropdownMenu.Trigger
            class={buttonVariants({ variant: "ghost", size: "xs" })}
            aria-label={t("channel.stoppedTask.reassignLabel", { name: props.member.name })}
          >
            {t("channel.stoppedTask.reassign")}
          </DropdownMenu.Trigger>
          <DropdownMenu.Portal>
            <DropdownMenu.Content>
              <For each={others()}>
                {(member) => (
                  <DropdownMenu.Item onSelect={() => props.resume(props.job.taskId, member.agentId)}>
                    {member.name}
                  </DropdownMenu.Item>
                )}
              </For>
            </DropdownMenu.Content>
          </DropdownMenu.Portal>
        </DropdownMenu.Root>
      </Show>
      <Show when={props.onCancel}>
        {(cancel) => (
          <Button size="xs" variant="ghost" onClick={() => cancel()(props.job.taskId)}>
            {t("channel.stoppedTask.cancel")}
          </Button>
        )}
      </Show>
    </div>
  );
}

function WaitingList(props: AgentProps) {
  const { t } = useText();
  return (
    <>
      <p class="channel-work-waiting-label">{t("channel.work.waitingFor", { name: props.member.name })}</p>
      <ol class="channel-work-waiting">
        <For each={props.member.waiting}>
          {(job) => (
            <li class="channel-work-waiting-item" title={job.full}>
              <span class="channel-work-title">{job.title}</span>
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
    </>
  );
}
