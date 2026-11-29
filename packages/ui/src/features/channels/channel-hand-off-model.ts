export type ChannelHandOffState =
  | { kind: "waiting"; after?: string }
  | { kind: "working"; since: string }
  | { kind: "done"; since: string; endedAt?: string }
  | { kind: "failed" }
  | { kind: "stopped" };

export interface ChannelHandOffJob {
  taskId: string;
  agentId: string;
  agentName: string;
  title: string;
  preview: string;
  full: string;
  files: string[];
  state: ChannelHandOffState;
}

export interface ChannelHandOffRow {
  kind: "hand-off";
  fromAgentId: string;
  fromName: string;
  request?: string;
  jobs: ChannelHandOffJob[];
}

export interface ChannelNoteRow {
  kind: "note";
  fromAgentId: string;
  fromName: string;
  toAgentId: string;
  toName: string;
  jobTitle?: string;
  text: string;
}

export type ChannelHandOffModel = ChannelHandOffRow | ChannelNoteRow;
