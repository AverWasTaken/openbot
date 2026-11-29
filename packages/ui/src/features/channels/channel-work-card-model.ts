export type ChannelWorkWaitReason =
  | { kind: "after-job"; title: string }
  | { kind: "other-channel"; channel: string }
  | { kind: "channel-full" }
  | { kind: "free" };

export interface ChannelWorkNote {
  taskId: string;
  from: string;
  text: string;
  read: boolean;
}

export interface ChannelWorkJob {
  taskId: string;
  agentId: string;
  title: string;
  full: string;
  state: "working" | "waiting" | "done" | "failed" | "stopped";
  status?: string;
  reason?: string;
  minutes?: number;
  progress?: { done: number; total: number };
  helpers?: { count: number; running: number; current?: string; titles: string[] };
  notes: ChannelWorkNote[];
  resumable?: boolean;
  waitReason?: ChannelWorkWaitReason;
}

export interface ChannelWorkAgent {
  agentId: string;
  name: string;
  jobs: ChannelWorkJob[];
  waiting: ChannelWorkJob[];
}

export interface ChannelWorkGroup {
  handedOffBy: { id: string; name: string } | null;
  working: number;
  waiting: number;
  stopped: number;
  done: number;
  total: number;
  agents: ChannelWorkAgent[];
}

export type ChannelHelperState = "running" | "completed" | "failed" | "stopped";

export interface ChannelHelpersEvent {
  agentName: string;
  helpers: { id: string; title: string; state: ChannelHelperState }[];
}

export interface ChannelWorkCardModel {
  groups: ChannelWorkGroup[];
}
