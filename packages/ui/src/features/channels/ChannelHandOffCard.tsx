import { Button, Check, ChevronDown, CornerDownRight, IconButton } from "@openbot/ui";
import { createSignal, For, onCleanup, Show } from "solid-js";
import { avatarHeadColor } from "../../bloub-avatar";
import type { AgentProfile } from "../../data";
import { useText } from "../../text";
import { AgentAvatar } from "../agents/AgentAvatar";
import { MarkdownMessageText } from "../conversation/MarkdownMessageText";
import type {
  ChannelHandOffJob,
  ChannelHandOffModel,
  ChannelHandOffRow,
  ChannelHandOffState,
  ChannelNoteRow,
} from "./channel-hand-off-model";

const CLOCK_MS = 30_000;

export interface ChannelHandOffCardProps {
  model: ChannelHandOffModel;
  time: string;
  agents: AgentProfile[];
  onSelectAgent: (agentId: string) => void;
  onOpenLink: (url: string) => void;
  onOpenSharedFile?: ((path: string) => void) | undefined;
}

export function ChannelHandOffCard(props: ChannelHandOffCardProps) {
  return (
    <Show
      when={props.model.kind === "hand-off" ? props.model : undefined}
      fallback={
        <Show when={props.model.kind === "note" ? props.model : undefined}>
          {(note) => <NoteLine {...props} note={note()} />}
        </Show>
      }
    >
      {(handOff) => <HandOffBlock {...props} handOff={handOff()} />}
    </Show>
  );
}

function agentOf(agents: readonly AgentProfile[], id: string) {
  return agents.find((candidate) => candidate.id === id);
}

function nameColor(agents: readonly AgentProfile[], id: string): string {
  const agent = agentOf(agents, id);
  return avatarHeadColor(agent?.avatarSeed ?? id, agent?.avatarHue ?? null, agent?.avatarColor ?? null);
}

function AgentName(props: { agents: readonly AgentProfile[]; id: string; name: string }) {
  return (
    <span class="channel-hand-off-agent">
      <AgentAvatar
        agent={agentOf(props.agents, props.id)}
        seed={agentOf(props.agents, props.id) ? undefined : props.id}
        class="channel-hand-off-avatar"
      />
      <span class="channel-hand-off-name" style={`--channel-hand-off-name-color: ${nameColor(props.agents, props.id)}`}>
        {agentOf(props.agents, props.id)?.name ?? props.name}
      </span>
    </span>
  );
}

function useClock() {
  const [now, setNow] = createSignal(Date.now());
  const timer = window.setInterval(() => setNow(Date.now()), CLOCK_MS);
  onCleanup(() => window.clearInterval(timer));
  return now;
}

function minutesBetween(start: string, end: number): number {
  return Math.max(0, Math.floor((end - Date.parse(start)) / 60_000));
}

function StateChip(props: { state: ChannelHandOffState; now: number }) {
  const { t } = useText();
  const label = () => {
    const state = props.state;
    if (state.kind === "waiting")
      return state.after ? t("channel.handOff.waitingAfter", { title: state.after }) : t("channel.handOff.waiting");
    if (state.kind === "working")
      return t("channel.handOff.working", { count: minutesBetween(state.since, props.now) });
    if (state.kind === "done")
      return state.endedAt
        ? t("channel.handOff.doneAfter", { count: minutesBetween(state.since, Date.parse(state.endedAt)) })
        : t("channel.handOff.done");
    if (state.kind === "failed") return t("channel.handOff.failed");
    return t("channel.handOff.stopped");
  };
  return (
    <span class="channel-hand-off-chip" data-state={props.state.kind}>
      <Show when={props.state.kind === "done"}>
        <Check class="channel-hand-off-chip-mark" aria-hidden="true" />
      </Show>
      {label()}
    </span>
  );
}

function JobBody(props: ChannelHandOffCardProps & { job: ChannelHandOffJob; open: boolean }) {
  return (
    <Show
      when={props.open}
      fallback={
        <>
          <Show when={props.job.preview}>
            <p class="channel-hand-off-preview">{props.job.preview}</p>
          </Show>
          <Show when={props.job.files.length > 0}>
            <p class="channel-hand-off-files">
              <For each={props.job.files}>{(file) => <span class="channel-hand-off-file">{file}</span>}</For>
            </p>
          </Show>
        </>
      }
    >
      <div class="channel-hand-off-full">
        <MarkdownMessageText
          body={props.job.full}
          agents={props.agents}
          onSelectAgent={props.onSelectAgent}
          onOpenLink={props.onOpenLink}
          onOpenSharedFile={props.onOpenSharedFile}
        />
      </div>
    </Show>
  );
}

function HandOffBlock(props: ChannelHandOffCardProps & { handOff: ChannelHandOffRow }) {
  const { t } = useText();
  const now = useClock();
  const [open, setOpen] = createSignal<ReadonlySet<string>>(new Set());
  const toggle = (taskId: string): void => {
    setOpen((current) => {
      const next = new Set(current);
      if (next.has(taskId)) next.delete(taskId);
      else next.add(taskId);
      return next;
    });
  };
  const single = () => (props.handOff.jobs.length === 1 ? props.handOff.jobs[0] : undefined);
  return (
    <div class="channel-hand-off">
      <p class="channel-hand-off-event">
        <AgentName agents={props.agents} id={props.handOff.fromAgentId} name={props.handOff.fromName} />
        <Show
          when={single()}
          fallback={<span>{t("channel.handOff.handedJobs", { count: props.handOff.jobs.length })}</span>}
        >
          {(job) => (
            <>
              <span>{t("channel.handOff.handedJobTo")}</span>
              <AgentName agents={props.agents} id={job().agentId} name={job().agentName} />
            </>
          )}
        </Show>
        <time class="channel-hand-off-time">{props.time}</time>
      </p>
      <section
        class="channel-hand-off-card"
        style={`--channel-hand-off-color: ${nameColor(props.agents, single()?.agentId ?? props.handOff.fromAgentId)}`}
        aria-label={
          single()
            ? t("channel.handOff.region", {
                from: props.handOff.fromName,
                to: single()?.agentName ?? "",
                title: single()?.title ?? "",
              })
            : t("channel.handOff.regionMany", { from: props.handOff.fromName, count: props.handOff.jobs.length })
        }
      >
        <For each={props.handOff.jobs}>
          {(job) => (
            <div class="channel-hand-off-job" data-open={open().has(job.taskId) ? "" : undefined}>
              <div class="channel-hand-off-head">
                <Show when={!single()}>
                  <AgentName agents={props.agents} id={job.agentId} name={job.agentName} />
                </Show>
                <span class="channel-hand-off-title">{job.title}</span>
                <StateChip state={job.state} now={now()} />
                <Show when={!single()}>
                  <IconButton
                    class="channel-hand-off-row-toggle"
                    label={open().has(job.taskId) ? t("channel.handOff.showLess") : t("channel.handOff.showFull")}
                    aria-expanded={open().has(job.taskId) ? "true" : "false"}
                    variant="ghost"
                    size="icon-xs"
                    onClick={() => toggle(job.taskId)}
                  >
                    <ChevronDown aria-hidden="true" />
                  </IconButton>
                </Show>
              </div>
              <Show
                when={single()}
                fallback={
                  <Show when={open().has(job.taskId)}>
                    <JobBody {...props} job={job} open />
                  </Show>
                }
              >
                <Show when={props.handOff.request}>
                  {(request) => (
                    <p class="channel-hand-off-request">{t("channel.handOff.forMessage", { text: request() })}</p>
                  )}
                </Show>
                <JobBody {...props} job={job} open={open().has(job.taskId)} />
                <Button
                  size="xs"
                  variant="ghost"
                  class="channel-hand-off-toggle"
                  aria-expanded={open().has(job.taskId) ? "true" : "false"}
                  onClick={() => toggle(job.taskId)}
                >
                  {open().has(job.taskId) ? t("channel.handOff.showLess") : t("channel.handOff.showFull")}
                </Button>
              </Show>
            </div>
          )}
        </For>
      </section>
    </div>
  );
}

function NoteLine(props: ChannelHandOffCardProps & { note: ChannelNoteRow }) {
  const { t } = useText();
  return (
    <p class="channel-hand-off-event channel-hand-off-note">
      <CornerDownRight class="channel-hand-off-note-mark" aria-hidden="true" />
      <AgentName agents={props.agents} id={props.note.fromAgentId} name={props.note.fromName} />
      <span>{t("channel.handOff.noteFor")}</span>
      <AgentName agents={props.agents} id={props.note.toAgentId} name={props.note.toName} />
      <Show when={props.note.jobTitle}>
        {(title) => (
          <span>
            {t("channel.handOff.noteOn")} <span class="channel-hand-off-title">{title()}</span>
          </span>
        )}
      </Show>
      <span class="channel-hand-off-note-text">{t("channel.work.noteText", { text: props.note.text })}</span>
      <time class="channel-hand-off-time">{props.time}</time>
    </p>
  );
}
