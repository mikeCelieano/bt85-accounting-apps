import type { EntryListRow } from "@/lib/api";
import { todayWIB } from "@/lib/format";

type RightsInput = Pick<EntryListRow, "created_by" | "created_at" | "entry_date" | "voided_at" | "is_in_out_total" | "has_pending_request">;
type RightsUser = { role: "staff" | "manager"; user_id: string; window_start: string };

/** Mirrors the database rules; it only decides which buttons to offer, the server still checks every call. */
export function entryRights(row: RightsInput, me: RightsUser, today: string) {
  const manager = me.role === "manager";
  const open = !row.is_in_out_total && row.voided_at === null;
  const own = row.created_by === me.user_id;
  const createdToday = todayWIB(new Date(row.created_at)) === today;
  return {
    manager,
    change: open && (manager || (own && createdToday && row.entry_date === today)),
    request: open && !manager && own && !createdToday && row.entry_date >= me.window_start && !row.has_pending_request,
    restore: manager && row.voided_at !== null && !row.is_in_out_total,
  };
}
