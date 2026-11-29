import { Button, ChevronDown, CircleCheck, LoaderCircle, Marker, MarkerContent, X } from "@openbot/ui";
import { createSignal, createUniqueId, For, Match, Show, Switch } from "solid-js";
import { useText } from "../../text";
import type { ChannelHelperState, ChannelHelpersEvent } from "./channel-work-card-model";

export interface ChannelHelpersLineProps {
  event: ChannelHelpersEvent;
  time: string;
}

export function ChannelHelpersLine(props: ChannelHelpersLineProps) {
  const { t } = useText();
  const listId = createUniqueId();
  const [open, setOpen] = createSignal(false);
  const stateText = (state: ChannelHelperState) => {
    if (state === "running") return t("channel.work.stateWorking");
    if (state === "completed") return t("channel.work.helperDone");
    if (state === "failed") return t("channel.work.stateFailed");
    return t("channel.work.stateStopped");
  };
  return (
    <Marker class="chat-action-marker channel-helpers-line" role="group">
      <div class="chat-action-marker-summary">
        <MarkerContent class="chat-action-marker-content">
          <Button
            size="xs"
            variant="ghost"
            class="channel-helpers-toggle"
            aria-expanded={open() ? "true" : "false"}
            aria-controls={listId}
            onClick={() => setOpen((value) => !value)}
          >
            <span class="chat-action-marker-label">
              {t("channel.work.helpersStarted", { name: props.event.agentName, count: props.event.helpers.length })}
            </span>
            <ChevronDown class="channel-helpers-chevron" aria-hidden="true" />
          </Button>
          <span class="chat-action-marker-time">{props.time}</span>
        </MarkerContent>
        <Show when={open()}>
          <ul class="channel-helpers-list" id={listId}>
            <For each={props.event.helpers}>
              {(helper) => (
                <li class="channel-helpers-item" data-state={helper.state}>
                  <span class="channel-helpers-mark" role="img" aria-label={stateText(helper.state)}>
                    <Switch fallback={<X aria-hidden="true" />}>
                      <Match when={helper.state === "completed"}>
                        <CircleCheck aria-hidden="true" />
                      </Match>
                      <Match when={helper.state === "running"}>
                        <LoaderCircle aria-hidden="true" />
                      </Match>
                    </Switch>
                  </span>
                  <span class="channel-helpers-title">{helper.title}</span>
                </li>
              )}
            </For>
          </ul>
        </Show>
      </div>
    </Marker>
  );
}
