import type { ChannelWorkAgent, ChannelWorkCardModel, ChannelWorkJob } from "./channel-work-card-model";

const PICTURES = 3;

export interface ChannelWorkLine {
  working: ChannelWorkJob[];
  workingAgents: ChannelWorkAgent[];
  waiting: ChannelWorkJob[];
  problem: ChannelWorkJob | undefined;
  done: number;
  pictureAgents: ChannelWorkAgent[];
  agentOf: (job: ChannelWorkJob) => ChannelWorkAgent | undefined;
}

export function channelWorkLine(model: ChannelWorkCardModel): ChannelWorkLine {
  const agents = model.groups.flatMap((group) => group.agents);
  const jobs = agents.flatMap((agent) => agent.jobs);
  const working = jobs.filter((job) => job.state === "working");
  const waiting = agents.flatMap((agent) => agent.waiting);
  const problem = jobs.find((job) => job.state === "stopped") ?? jobs.find((job) => job.state === "failed");
  const agentOf = (job: ChannelWorkJob) => agents.find((agent) => agent.agentId === job.agentId);
  const unique = (list: readonly ChannelWorkJob[]) => {
    const seen = new Map<string, ChannelWorkAgent>();
    for (const job of list) {
      const agent = agentOf(job);
      if (agent && !seen.has(agent.agentId)) seen.set(agent.agentId, agent);
    }
    return [...seen.values()];
  };
  const workingAgents = unique(working);
  const pictured = problem ? unique([problem]) : workingAgents.length > 0 ? workingAgents : unique(waiting);
  return {
    working,
    workingAgents,
    waiting,
    problem,
    done: jobs.filter((job) => job.state === "done").length,
    pictureAgents: pictured.slice(0, PICTURES),
    agentOf,
  };
}
