"use client";

import { useMemo, useRef, useState } from "react";
import { Banner, ConfirmDialog, FormDialog, SkeletonList, TextArea } from "@/components/ui";
import { enqueue, removeFromOutbox, type OutboxItem, type OutboxPayload } from "@/features/offline/outbox";
import {
  findSimilarEntries,
  newId,
  type EntryKind,
  type EntryListRow,
  type ReferenceData,
  type SimilarEntryQuery,
} from "@/lib/api";
import { useMe } from "@/lib/auth";
import { formatDateSafe, formatIDR, formatTimeSafe } from "@/lib/format";
import { useDropLinesConfirm } from "./drop-lines-confirm";
import { createEntry, proposeByKind } from "./entry-api";
import { EntryFields, focusField } from "./entry-fields";
import {
  emptyValues,
  firstInvalid,
  needsProposal,
  REASON_MAX,
  soleDestination,
  settleValues,
  summaryNames,
  toPayload,
  validate,
  valuesFromOutbox,
  withoutErrors,
  type DateRules,
  type FormErrors,
  type FormValues,
} from "./form-model";
import { KIND_LABEL, NEEDS_INTERNET } from "./labels";
import { sameLines } from "./line-model";
import type { Loaded } from "./reference-data";
import type { AsyncData } from "./use-async";

export type EntryOutcome =
  | { type: "saved"; kind: EntryKind; id: string; version: number; amount: number; accountName: string; counterName: string | null; text: string }
  | { type: "queued"; reason: "offline" | "session" }
  | { type: "proposed" };

const TITLE: Record<EntryKind, string> = {
  inflow: "Catat Pemasukan",
  outflow: "Catat Pengeluaran",
  transfer: "Transfer",
};

const SUBMIT_VARIANT = { inflow: "inflow", outflow: "outflow", transfer: "transfer" } as const;

const QUEUE_UNAVAILABLE =
  "Catatan belum tersimpan, dan HP ini tidak bisa menyimpannya sementara. Sambungkan internet lalu simpan lagi.";

function similarQuery(kind: EntryKind, values: FormValues): SimilarEntryQuery {
  const amount = values.amount ?? 0;
  return kind === "transfer"
    ? { kind, entry_date: values.date, account_id: values.accountId, counter_account_id: values.destinationId, amount }
    : { kind, entry_date: values.date, account_id: values.accountId, subcategory_id: values.subcategoryId, amount };
}

function sameValues(a: FormValues, b: FormValues): boolean {
  return (Object.keys(a) as (keyof FormValues)[]).every((key) => (key === "lines" ? sameLines(a.lines, b.lines) : a[key] === b[key]));
}

type Props = {
  open: boolean;
  kind: EntryKind;
  accountId: string;
  accountName: string;
  today: string;
  reference: AsyncData<Loaded<ReferenceData>>;
  /** Current saldo of the kas, for "Pakai seluruh saldo". */
  balance: number | null;
  /** Fields kept from the entry just saved, for "Catat lagi". */
  carryOver?: Partial<FormValues>;
  /** An unsent entry the server refused, reopened for correction under the same id. */
  repair: OutboxItem | null;
  onClose: () => void;
  onDone: (outcome: EntryOutcome, carryOver: Partial<FormValues>) => void;
};

export function EntryDialog({ open, kind: initialKind, accountId, accountName, today, reference, balance, carryOver, repair, onClose, onDone }: Props) {
  const me = useMe();
  const rules = useMemo<DateRules>(() => ({ today, min: me.role === "staff" ? me.window_start : null }), [today, me.role, me.window_start]);
  const loaded = reference.data?.ok ? reference.data.data : null;

  const [initial] = useState<{ kind: EntryKind; values: FormValues }>(() =>
    repair
      ? { kind: repair.kind, values: valuesFromOutbox(repair) }
      : { kind: initialKind, values: { ...emptyValues(today), accountId, ...carryOver } },
  );
  const kind = initial.kind;
  const [values, setValues] = useState(initial.values);
  const [errors, setErrors] = useState<FormErrors>({});
  const [reason, setReason] = useState("");
  const [reasonError, setReasonError] = useState<string | null>(null);
  const [entryId, setEntryId] = useState(() => (repair && repair.error_key !== "duplicate_id" ? repair.id : newId()));
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [similar, setSimilar] = useState<EntryListRow | null>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  const busy = useRef(false);
  const drop = useDropLinesConfirm();

  const proposal = needsProposal(me.role, values.date, today);
  const dirty = !sameValues(values, initial.values) || reason !== "";

  const effective = useMemo<FormValues>(() => {
    if (!loaded) return values;
    const filled = kind === "transfer" && !values.destinationId ? { ...values, destinationId: soleDestination(loaded, values.accountId) } : values;
    return settleValues(kind, filled, loaded);
  }, [kind, loaded, values]);

  const change = (patch: Partial<FormValues>) => {
    setValues((current) => ({ ...current, ...patch }));
    setErrors((current) => withoutErrors(current, patch, values));
  };

  const finish = async (outcome: EntryOutcome) => {
    if (repair) await removeFromOutbox(me.user_id, repair.id).catch(() => undefined);
    onDone(outcome, kind === "transfer" ? {} : { categoryId: effective.categoryId });
  };

  const savedOutcome = (id: string, version: number): EntryOutcome => {
    const names = loaded ? summaryNames(kind, effective, loaded) : null;
    const item = names?.item_code === "OTHERS" ? null : names?.item;
    const place =
      kind === "transfer"
        ? `Ke ${names?.counter_account ?? ""}`
        : names?.lines
          ? `${names.category ?? ""} ·\u00a0${names.lines.length} barang`
          : [[names?.category, names?.subcategory].filter(Boolean).join(" / "), item].filter(Boolean).join(" · ");
    return {
      type: "saved",
      kind,
      id,
      version,
      amount: effective.amount ?? 0,
      accountName,
      counterName: names?.counter_account ?? null,
      text: `Tersimpan: ${KIND_LABEL[kind]} ${formatIDR(effective.amount ?? 0)} · ${place}`,
    };
  };

  const queue = async (payload: OutboxPayload, reasonKey: "offline" | "session") => {
    if (!loaded) return;
    try {
      await enqueue(me.user_id, kind, payload, summaryNames(kind, effective, loaded));
    } catch {
      setError(QUEUE_UNAVAILABLE);
      return;
    }
    await finish({ type: "queued", reason: reasonKey });
  };

  const saveDirectly = async () => {
    const payload = toPayload(kind, effective, entryId);
    const todayEntry = effective.date === today;
    if (!navigator.onLine) {
      if (todayEntry) await queue(payload, "offline");
      else setError(NEEDS_INTERNET);
      return;
    }
    const result = await createEntry(kind, payload);
    if (result.ok) {
      await finish(savedOutcome(result.data.id, result.data.version));
    } else if (todayEntry && result.error.key === "network") {
      await queue(payload, "offline");
    } else if (todayEntry && result.error.key === "not_authenticated") {
      await queue(payload, "session");
    } else {
      if (result.error.key === "duplicate_id") setEntryId(newId());
      setError(result.error.message);
    }
  };

  const propose = async () => {
    if (!navigator.onLine) {
      setError(NEEDS_INTERNET);
      return;
    }
    const result = await proposeByKind(kind, toPayload(kind, effective, entryId), reason.trim());
    if (result.ok) await finish({ type: "proposed" });
    else if (result.error.key === "date_is_today") await saveDirectly();
    else setError(result.error.message);
  };

  const run = async (action: () => Promise<void>) => {
    busy.current = true;
    setSubmitting(true);
    setError(null);
    try {
      await action();
    } finally {
      busy.current = false;
      setSubmitting(false);
    }
  };

  const submit = async () => {
    if (busy.current || !loaded) return;
    const found = validate(kind, effective, rules, loaded ?? undefined);
    setErrors(found);
    const missingReason = proposal && reason.trim() === "";
    setReasonError(missingReason ? "Isi alasan pengajuan." : null);
    const invalid = firstInvalid(found);
    if (invalid) {
      focusField(rootRef.current, invalid);
      return;
    }
    if (missingReason) {
      focusField(rootRef.current, "reason");
      return;
    }
    if (proposal) {
      await run(propose);
      return;
    }
    await run(async () => {
      if (navigator.onLine) {
        const found = await findSimilarEntries(similarQuery(kind, effective));
        if (found.ok && found.data.length > 0) {
          setSimilar(found.data[0]);
          return;
        }
      }
      await saveDirectly();
    });
  };

  const target = similar && (kind === "transfer" ? similar.counter_account_name : similar.subcategory_name);
  const when = effective.date === today ? "Hari ini" : `Pada ${formatDateSafe(effective.date)}`;
  const loadError = reference.data?.ok === false ? reference.data.message : null;
  const noDestination = kind === "transfer" && loaded !== null && !loaded.accounts.some((account) => account.id !== effective.accountId);

  return (
    <>
      <FormDialog
        open={open}
        title={TITLE[kind]}
        onClose={onClose}
        onSubmit={submit}
        dirty={dirty}
        submitLabel={proposal ? "Kirim pengajuan" : "Simpan"}
        submittingLabel={proposal ? "Mengirim…" : "Menyimpan…"}
        submitVariant={proposal ? "primary" : SUBMIT_VARIANT[kind]}
        submitting={submitting}
        submitDisabled={noDestination}
        size={effective.lines.length > 0 ? "lg" : undefined}
        error={error}
      >
        <div ref={rootRef} className="flex flex-col gap-4">
          {loaded ? (
            <EntryFields
              mode="create"
              kind={kind}
              accountName={accountName}
              values={effective}
              errors={errors}
              onChange={change}
              reference={loaded}
              rules={rules}
              sourceBalance={balance === null ? null : { name: accountName, amount: balance }}
              onDropLines={drop.ask}
              disabled={submitting}
              afterDate={
                proposal && (
                  <>
                    <Banner tone="info">Tanggal selain hari ini perlu persetujuan manager. Catatan akan dikirim sebagai pengajuan.</Banner>
                    <div data-field="reason">
                      <TextArea
                        label="Alasan pengajuan"
                        maxLength={REASON_MAX}
                        value={reason}
                        error={reasonError}
                        disabled={submitting}
                        onChange={(event) => {
                          setReason(event.currentTarget.value);
                          setReasonError(null);
                        }}
                      />
                    </div>
                  </>
                )
              }
            />
          ) : loadError ? (
            <Banner tone="danger" title="Formulir belum bisa dibuka" action={{ label: "Coba lagi", onClick: reference.reload }}>
              {loadError}
            </Banner>
          ) : (
            <SkeletonList rows={4} />
          )}
        </div>
      </FormDialog>
      {drop.dialog}

      <ConfirmDialog
        open={similar !== null}
        title="Catatan yang sama sudah ada"
        confirmLabel="Tetap simpan"
        onConfirm={() => {
          setSimilar(null);
          void run(saveDirectly);
        }}
        onDismiss={() => setSimilar(null)}
      >
        {similar &&
          `${when} sudah ada ${KIND_LABEL[kind]} ${formatIDR(similar.amount)} untuk ${target ?? ""} di ${similar.account_name}, dicatat oleh ${
            similar.created_by_name ?? "pengguna lain"
          } pukul ${formatTimeSafe(similar.created_at)}. Simpan lagi?`}
      </ConfirmDialog>
    </>
  );
}
