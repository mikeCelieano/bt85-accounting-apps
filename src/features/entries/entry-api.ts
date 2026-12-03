import {
  createInflow,
  createOutflow,
  createTransfer,
  proposeEntry,
  updateInflow,
  updateOutflow,
  updateTransfer,
  type ApiResult,
  type ChangeRequestRow,
  type CreateInflowPayload,
  type CreateOutflowPayload,
  type CreateTransferPayload,
  type EntryKind,
  type EntryRow,
} from "@/lib/api";
import type { OutboxPayload } from "@/features/offline/outbox";

export function createEntry(kind: EntryKind, payload: OutboxPayload): Promise<ApiResult<EntryRow>> {
  switch (kind) {
    case "inflow":
      return createInflow(payload as CreateInflowPayload);
    case "outflow":
      return createOutflow(payload as CreateOutflowPayload);
    case "transfer":
      return createTransfer(payload as CreateTransferPayload);
  }
}

export function proposeByKind(kind: EntryKind, payload: OutboxPayload, reason: string): Promise<ApiResult<ChangeRequestRow>> {
  switch (kind) {
    case "inflow":
      return proposeEntry("inflow", payload as CreateInflowPayload, reason);
    case "outflow":
      return proposeEntry("outflow", payload as CreateOutflowPayload, reason);
    case "transfer":
      return proposeEntry("transfer", payload as CreateTransferPayload, reason);
  }
}

/** An outflow always carries its whole list, `[]` for a single item, so an update never depends on what is stored. */
export function updateEntry(kind: EntryKind, payload: OutboxPayload, expectedVersion: number): Promise<ApiResult<EntryRow>> {
  switch (kind) {
    case "inflow":
      return updateInflow({ ...(payload as CreateInflowPayload), expected_version: expectedVersion });
    case "outflow": {
      const outflow = payload as CreateOutflowPayload;
      return updateOutflow({ ...outflow, lines: outflow.lines ?? [], expected_version: expectedVersion });
    }
    case "transfer":
      return updateTransfer({ ...(payload as CreateTransferPayload), expected_version: expectedVersion });
  }
}
