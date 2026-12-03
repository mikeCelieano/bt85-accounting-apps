import { openDB, type DBSchema, type IDBPDatabase } from "idb";
import type {
  ApiErrorKey,
  CreateInflowPayload,
  CreateOutflowPayload,
  CreateTransferPayload,
  EntryKind,
} from "@/lib/api";

export type OutboxPayload = CreateInflowPayload | CreateOutflowPayload | CreateTransferPayload;

/** Names as they were when the entry was written, so the list reads correctly without any lookup. */
export type OutboxSummary = {
  category: string | null;
  subcategory: string | null;
  account: string;
  counter_account: string | null;
  /** The employee of a per-employee outflow; missing in items queued by an older version. */
  employee?: string | null;
  /** The Nama barang of a Pembelian outflow and its code; missing in items queued by an older version. */
  item?: string | null;
  item_code?: "OTHERS" | null;
  /** In order; missing for a single item and in items queued by an older version. */
  lines?: OutboxSummaryLine[];
};

export type OutboxSummaryLine = { subcategory: string | null; item: string | null; item_code: "OTHERS" | null; amount: number };

export type OutboxItem = {
  /** The client-generated entry id; resending it is idempotent on the server. */
  id: string;
  user_id: string;
  kind: EntryKind;
  payload: OutboxPayload;
  summary: OutboxSummary;
  created_at: string;
  status: "pending" | "failed";
  error: string | null;
  error_key: ApiErrorKey | null;
};

interface OutboxSchema extends DBSchema {
  items: { key: string; value: OutboxItem; indexes: { by_user: string } };
}

let connection: Promise<IDBPDatabase<OutboxSchema>> | null = null;

function database(): Promise<IDBPDatabase<OutboxSchema>> {
  connection ??= openDB<OutboxSchema>("bt85-outbox", 1, {
    upgrade(db) {
      db.createObjectStore("items", { keyPath: "id" }).createIndex("by_user", "user_id");
    },
  }).catch((error: unknown) => {
    connection = null;
    throw error;
  });
  return connection;
}

export async function putItem(item: OutboxItem): Promise<void> {
  await (await database()).put("items", item);
}

export async function getItem(userId: string, id: string): Promise<OutboxItem | null> {
  const item = await (await database()).get("items", id);
  return item && item.user_id === userId ? item : null;
}

export async function listItems(userId: string): Promise<OutboxItem[]> {
  const items = await (await database()).getAllFromIndex("items", "by_user", userId);
  return items.sort((a, b) => a.created_at.localeCompare(b.created_at));
}

export async function deleteItem(userId: string, id: string): Promise<void> {
  const db = await database();
  const item = await db.get("items", id);
  if (item && item.user_id === userId) await db.delete("items", id);
}
