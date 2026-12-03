import {
  createInflow,
  createOutflow,
  createTransfer,
  proposeEntry,
  type ApiError,
  type ApiResult,
  type CreateInflowPayload,
  type CreateOutflowPayload,
  type CreateTransferPayload,
  type EntryKind,
} from "@/lib/api";
import { formatDate } from "@/lib/format";
import {
  deleteItem,
  getItem,
  listItems,
  putItem,
  type OutboxItem,
  type OutboxPayload,
  type OutboxSummary,
  type OutboxSummaryLine,
} from "./outbox-db";

export type { OutboxItem, OutboxPayload, OutboxSummary, OutboxSummaryLine };

const CHANNEL = "bt85-outbox";
const LOCK = "bt85-outbox-flush";

/** Queued entries whose day had passed by the time they reached the server and went out as proposals instead. */
export type ProposedBatch = { count: number; accountId: string };

const changeListeners = new Set<() => void>();
const syncedListeners = new Set<() => void>();
const proposedListeners = new Set<(batch: ProposedBatch) => void>();
let channel: BroadcastChannel | null = null;

function notify(): void {
  changeListeners.forEach((listener) => listener());
}

function announce(): void {
  notify();
  channel?.postMessage("changed");
}

function ensureChannel(): void {
  if (channel || typeof BroadcastChannel === "undefined") return;
  channel = new BroadcastChannel(CHANNEL);
  channel.onmessage = notify;
}

/** Fires whenever the queue changes in this tab or another one. */
export function subscribeOutbox(listener: () => void): () => void {
  ensureChannel();
  changeListeners.add(listener);
  return () => changeListeners.delete(listener);
}

/** Fires after queued entries reached the server, so open screens can reload their data. */
export function subscribeSynced(listener: () => void): () => void {
  syncedListeners.add(listener);
  return () => syncedListeners.delete(listener);
}

/** Fires when queued entries were turned into proposals for a manager. */
export function subscribeProposed(listener: (batch: ProposedBatch) => void): () => void {
  proposedListeners.add(listener);
  return () => proposedListeners.delete(listener);
}

export function accountOfItem(item: OutboxItem): string {
  return "source_account_id" in item.payload ? item.payload.source_account_id : item.payload.account_id;
}

export async function enqueue(
  userId: string,
  kind: EntryKind,
  payload: OutboxPayload,
  summary: OutboxSummary,
): Promise<void> {
  await putItem({
    id: payload.id,
    user_id: userId,
    kind,
    payload,
    summary,
    created_at: new Date().toISOString(),
    status: "pending",
    error: null,
    error_key: null,
  });
  announce();
}

export function listOutbox(userId: string): Promise<OutboxItem[]> {
  return listItems(userId);
}

export async function removeFromOutbox(userId: string, id: string): Promise<void> {
  await deleteItem(userId, id);
  announce();
}

/** Entries still on this device (waiting or rejected): all of them are lost if the browser data is wiped. */
export async function countOutbox(userId: string): Promise<number> {
  return (await listItems(userId)).length;
}

function send(item: OutboxItem): Promise<ApiResult<unknown>> {
  switch (item.kind) {
    case "inflow":
      return createInflow(item.payload as CreateInflowPayload);
    case "outflow":
      return createOutflow(item.payload as CreateOutflowPayload);
    case "transfer":
      return createTransfer(item.payload as CreateTransferPayload);
  }
}

function propose(item: OutboxItem): Promise<ApiResult<unknown>> {
  const reason = `Dicatat saat offline pada ${formatDate(item.payload.entry_date)}`;
  switch (item.kind) {
    case "inflow":
      return proposeEntry("inflow", item.payload as CreateInflowPayload, reason);
    case "outflow":
      return proposeEntry("outflow", item.payload as CreateOutflowPayload, reason);
    case "transfer":
      return proposeEntry("transfer", item.payload as CreateTransferPayload, reason);
  }
}

// Failures that say nothing about the entry itself: keep it and try again later.
const keepKeys = new Set<ApiError["key"]>(["network", "not_authenticated"]);

async function flushLocked(userId: string, retryFailed: boolean): Promise<void> {
  let sent = 0;
  const proposed: OutboxItem[] = [];
  const items = await listItems(userId);
  for (const queued of items) {
    if (queued.status === "failed" && !retryFailed) continue;
    // Another tab may have sent or removed it while this loop was running.
    const item = await getItem(userId, queued.id);
    if (!item) continue;

    let result = await send(item);
    if (result.ok) {
      await deleteItem(userId, item.id);
      sent += 1;
      continue;
    }
    // The day passed while the entry waited: staff may no longer record it directly, but a manager can approve it.
    if (result.error.key === "not_today") {
      result = await propose(item);
      if (result.ok) {
        await deleteItem(userId, item.id);
        proposed.push(item);
        continue;
      }
    }
    if (keepKeys.has(result.error.key)) break;
    const stillThere = await getItem(userId, item.id);
    if (stillThere) {
      await putItem({ ...stillThere, status: "failed", error: result.error.message, error_key: result.error.key });
    }
  }
  announce();
  if (sent + proposed.length > 0) syncedListeners.forEach((listener) => listener());
  if (proposed.length > 0) proposedListeners.forEach((listener) => listener({ count: proposed.length, accountId: accountOfItem(proposed[0]) }));
}

let running: Promise<void> | null = null;

/** Sends waiting entries oldest first. `retryFailed` also retries the ones the server rejected earlier. */
export function flushOutbox(userId: string, options: { retryFailed?: boolean } = {}): Promise<void> {
  const retryFailed = options.retryFailed ?? false;
  if (running) return retryFailed ? running.then(() => flushOutbox(userId, options)) : running;
  const run = () => flushLocked(userId, retryFailed);
  // The same id makes a double send harmless; the lock only saves the extra requests.
  const task =
    typeof navigator !== "undefined" && navigator.locks
      ? navigator.locks.request(LOCK, { ifAvailable: true }, (lock) => (lock ? run() : undefined)).then(() => undefined)
      : run();
  running = task.finally(() => {
    running = null;
  });
  return running;
}
