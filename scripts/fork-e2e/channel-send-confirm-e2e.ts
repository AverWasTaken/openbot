import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { type AgentSummary, type ChannelPage, decodeChannelPage, parseChannelRead } from "@openbot/contracts/ipc";
import { CHANNEL_ROUTES, channelRequest } from "@openbot/contracts/team-protocol/channels-v1";
import { Effect } from "effect";
import { ChannelImages } from "../../src/backend/channel-images";
import { ChannelService } from "../../src/backend/channel-service";
import { runCauseEffect } from "../../src/backend/effect-boundary";
import { MailboxStore } from "../../src/backend/mailbox-store";
import { OpenBotDatabase } from "../../src/backend/openbot-database";
import { channelReadPage } from "../../src/main/team-api/route-channels";
import {
  confirmedChannelMessageId,
  NEWEST_HOST_PAGE,
} from "../../src/renderer/src/features/channels/channel-send-confirm";
import { writeReport } from "../channel-e2e-support";

const PERSON = { id: "member-jacob", name: "Jacob" };
const lead: AgentSummary = {
  id: "agent-lead",
  name: "Leo",
  title: "",
  description: "",
  notifications: false,
  provider: "codex",
  model: "gpt-5.5",
  reasoningEffort: "medium",
  threadId: null,
  workspacePath: "/workspace",
  preview: "",
  updatedAt: null,
  avatarSeed: "agent-lead",
  avatarHue: null,
  avatarUrl: null,
};
const report: {
  staleSyncedPageFindsMessage?: boolean;
  confirmedMessageId?: string | null;
  hostCopies?: number;
  hostCopiesAfterRetry?: number;
  passed: boolean;
} = { passed: false };

const directory = await mkdtemp(join(tmpdir(), "openbot-channel-send-confirm-"));
const database = new OpenBotDatabase(directory);
let service: ChannelService | null = null;
try {
  await Effect.runPromise(database.initialize());
  service = new ChannelService(
    database,
    new MailboxStore(directory, join(directory, "shared"), database),
    new ChannelImages(join(directory, "channel-images")),
    {
      agents: () => [lead],
      generate: () => Effect.die(new Error("No routing runs in this test.")),
      schedule: () => {},
      interrupt: () => Effect.void,
      busy: () => false,
      changed: () => {},
      error: (error) => {
        throw error;
      },
    },
  );
  const host = service;
  const channelId = randomUUID();
  await runCauseEffect(
    host.command(
      {
        type: "save",
        operationId: randomUUID(),
        channelId,
        draft: {
          name: "OpenBot Fork",
          title: "",
          instructions: "",
          members: [{ agentId: lead.id }],
          leadAgentId: lead.id,
        },
      },
      PERSON,
    ),
  );
  const viewer = {
    capabilities: new Set<string>(),
    hiddenAgentIds: new Set<string>(),
    channelHiddenAgentIds: new Set<string>(),
    memberId: PERSON.id,
  };
  const remoteRead = (body: unknown): ChannelPage => {
    const input = parseChannelRead(channelRequest(CHANNEL_ROUTES.read, body));
    const page = channelReadPage(host, input.channelId, input.beforeSequence, viewer);
    return decodeChannelPage(JSON.parse(JSON.stringify(page)));
  };
  const syncedBeforeSend = remoteRead({ channelId });
  const text = "So if i wanted my friend to try the fork he just has to download it from my repo?";
  const send = {
    type: "send" as const,
    operationId: randomUUID(),
    channelId,
    text,
    recipientAgentId: null,
    replyToMessageId: null,
    attachmentDraftIds: [],
  };
  await runCauseEffect(host.command(send, PERSON));
  const isOwnSender = (id: string) => id === PERSON.id;
  report.staleSyncedPageFindsMessage = syncedBeforeSend.messages.some((entry) => entry.message.text === text);
  report.confirmedMessageId = await confirmedChannelMessageId(
    syncedBeforeSend,
    syncedBeforeSend.throughSequence,
    text,
    isOwnSender,
    async () => remoteRead({ channelId, beforeSequence: NEWEST_HOST_PAGE }),
  );
  const stored = host.store.messages(channelId).filter((entry) => entry.message.text === text);
  report.hostCopies = stored.length;
  assert.equal(report.staleSyncedPageFindsMessage, false);
  assert.equal(stored.length, 1);
  assert.equal(report.confirmedMessageId, stored[0]?.id);
  await runCauseEffect(host.command(send, PERSON));
  report.hostCopiesAfterRetry = host.store.messages(channelId).filter((entry) => entry.message.text === text).length;
  assert.equal(report.hostCopiesAfterRetry, 1);
  report.passed = true;
} finally {
  process.stdout.write(`${writeReport("channel-send-confirm-e2e", report)}\n`);
  if (service) await Effect.runPromise(service.stop());
  database.close();
  await rm(directory, { recursive: true, force: true });
}
