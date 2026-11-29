import assert from "node:assert/strict";
import { writeReport } from "../channel-e2e-support";

Object.assign(globalThis, { window: globalThis });
const { createPendingSendStore } = await import(
  "../../src/renderer/src/features/conversation/stores/pending-send-store"
);

type Result = { messageId: string } | { error: string };
const target = { agentId: "channel:lost-messages", serverId: "remote-host" };
const draft = (text: string) => ({ text, attachments: [], replyToMessageId: null });
const store = createPendingSendStore();
const hostMessages: string[] = [];
const until = async (label: string, ready: () => boolean) => {
  const deadline = Date.now() + 10_000;
  while (!ready()) {
    if (Date.now() > deadline) throw new Error(`Timed out: ${label}`);
    await new Promise((resolve) => setTimeout(resolve, 20));
  }
};
const states = () => store.list(target).map((send) => [send.text, send.state, send.slow] as const);
const report: { steps: unknown[]; passed: boolean } = { steps: [], passed: false };

try {
  store.add(
    target,
    {
      draft: draft("So if i wanted my friend to try the fork"),
      text: "So if i wanted my friend to try the fork",
      retrySafe: true,
    },
    async () => ({
      error: "The channel action failed.",
    }),
  );
  await until("the first send to fail", () => store.list(target)[0]?.state === "failed");
  for (const text of ["image.png oh yeah also have donnie fix this bug", "leo?", "hello???"])
    store.add(target, { draft: draft(text), text, retrySafe: true }, async (send): Promise<Result> => {
      hostMessages.push(send.text);
      return { messageId: `host-${hostMessages.length}` };
    });
  await until("the later sends to reach the host", () => hostMessages.length === 3);
  assert.deepEqual(hostMessages, ["image.png oh yeah also have donnie fix this bug", "leo?", "hello???"]);
  assert.equal(store.list(target)[0]?.state, "failed");
  report.steps.push({ afterFailedSend: states(), hostMessages });

  let release: (result: Result) => void = () => {};
  store.add(
    target,
    { draft: draft("stuck send"), text: "stuck send", retrySafe: true },
    () => new Promise((resolve) => (release = resolve)),
  );
  const stuck = () => store.list(target).find((send) => send.text === "stuck send");
  await until("a stuck send to show as sending", () => stuck()?.slow === true);
  assert.equal(stuck()?.state, "sending");
  report.steps.push({ stuckSend: states() });
  release({ messageId: "host-stuck" });
  await until("the stuck send to finish", () => stuck()?.state === "sent");
  report.passed = true;
} finally {
  process.stdout.write(`${writeReport("channel-send-queue-e2e", report)}\n`);
}
