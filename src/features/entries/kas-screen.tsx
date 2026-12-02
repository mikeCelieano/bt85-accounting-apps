"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import {
  Banner,
  Button,
  ButtonLink,
  ConfirmDialog,
  EmptyState,
  MonthNavigator,
  SearchField,
  useToast,
  type BannerTone,
} from "@/components/ui";
import { accountOfItem, type OutboxItem } from "@/features/offline/outbox";
import { useOutbox } from "@/features/offline/use-outbox";
import {
  getCashBook,
  getTodaySummary,
  listChangeRequests,
  voidEntry,
  type ChangeRequestListRow,
  type EntryKind,
} from "@/lib/api";
import { useMe } from "@/lib/auth";
import { formatDate, formatIDR, formatMonthYear, monthBounds, monthOf } from "@/lib/format";
import { useCatalogChanges } from "@/lib/catalog-sync";
import { DetailDialog } from "./detail-dialog";
import { EntryDialog, type EntryOutcome } from "./entry-dialog";
import { HomeRedirect, kasHref } from "./home-redirect";
import { KasHeader, TodayStrip } from "./kas-header";
import { DELETE_CONSEQUENCE, NEEDS_INTERNET } from "./labels";
import { InlineEntryActions, BottomEntryActions } from "./entry-actions";
import { DesktopLedgerFilters, KindSegments, PhoneLedgerFilters } from "./ledger-filters";
import {
  activeFilterCount,
  categoryOptions,
  DEFAULT_SORT,
  entryLine,
  matchesFilters,
  NO_FILTERS,
  orderLines,
  outboxLine,
  proposalLine,
  rincianOptions,
  type LedgerFilters,
  type LedgerLine,
  type LedgerSort,
} from "./ledger-model";
import { LedgerTable } from "./ledger-table";
import { OutboxDialog } from "./outbox-dialog";
import { entryRights } from "./permissions";
import { ProposalDialog } from "./proposal-dialog";
import { loadBalances, useReferenceData } from "./reference-data";
import { StickyToolbar } from "./sticky-toolbar";
import { useAsyncData } from "./use-async";
import { useLayer } from "./use-layer";
import { useScrollHold } from "./use-scroll-hold";
import { useReloadOnSync } from "./use-synced";
import { useToday } from "./use-today";
import { useKeyboardOpen, usePhoneLayout } from "./viewport";
import type { FormValues } from "./form-model";

const UNDO_REASON = "Dihapus oleh pencatat segera setelah disimpan";
const MONTH_PATTERN = /^\d{4}-(0[1-9]|1[0-2])$/;
const STALE_AFTER_MS = 60_000;

type Notice =
  | { type: "saved"; outcome: Extract<EntryOutcome, { type: "saved" }>; carryOver: Partial<FormValues> }
  | { type: "plain"; tone: BannerTone; message: string; clearOnSync?: boolean };

type Account = { id: string; name: string; is_default: boolean };

function resolveMonth(raw: string | null, current: string, min: string | undefined): string {
  const month = raw !== null && MONTH_PATTERN.test(raw) ? raw : current;
  if (month > current) return current;
  return min && month < min ? min : month;
}

function loadBook(accountId: string, from: string, to: string, includeVoided: boolean) {
  return includeVoided ? getCashBook(accountId, from, to, { includeVoided: true }) : getCashBook(accountId, from, to);
}

function MonthFigure({ label, value, separated = false }: { label: string; value: number; separated?: boolean }) {
  return (
    <span className="flex flex-col sm:block sm:whitespace-nowrap">
      {separated && (
        <span aria-hidden className="hidden sm:inline">
          {"· "}
        </span>
      )}
      {label} <strong className="tabular-nums">{formatIDR(value)}</strong>
    </span>
  );
}

function UnknownKas({ accounts }: { accounts: Account[] }) {
  if (accounts.length === 0) return <HomeRedirect />;
  return (
    <EmptyState
      title="Kas tidak ditemukan"
      description="Kas ini tidak ada, atau Anda tidak boleh memakainya. Pilih salah satu kas berikut."
      action={
        <div className="flex flex-wrap justify-center gap-2">
          {accounts.map((account) => (
            <ButtonLink key={account.id} href={kasHref(account.id)} variant="secondary">
              {account.name}
            </ButtonLink>
          ))}
        </div>
      }
    />
  );
}

export function KasScreen() {
  const me = useMe();
  const params = useSearchParams();
  const id = params.get("id");
  if (!id) return <HomeRedirect />;
  const account = me.accounts.find((candidate) => candidate.id === id);
  if (!account) return <UnknownKas accounts={me.accounts} />;
  return <KasPage key={account.id} account={account} rawMonth={params.get("bulan")} />;
}

type EntryRequest = { kind: EntryKind; repair: OutboxItem | null; carryOver?: Partial<FormValues> };

const KEEP_CLEAR_OF_BAR =
  "[&_:is(a,button,input,select,textarea,[tabindex='0']):not(thead_*):not([data-sticky-bar]_*)]:scroll-mt-(--bar-clearance)";

function KasPage({ account, rawMonth }: { account: Account; rawMonth: string | null }) {
  const me = useMe();
  const router = useRouter();
  const today = useToday();
  const currentMonth = monthOf(today);
  const minMonth = me.role === "staff" ? monthOf(me.window_start) : undefined;
  const month = resolveMonth(rawMonth, currentMonth, minMonth);
  const bounds = monthBounds(month);
  const from = me.role === "staff" && bounds.from < me.window_start ? me.window_start : bounds.from;

  const [showVoided, setShowVoided] = useState(false);
  const [filters, setFilters] = useState<LedgerFilters>(NO_FILTERS);
  const [sort, setSort] = useState<LedgerSort>(DEFAULT_SORT);
  const toast = useToast();
  const [notice, setNotice] = useState<Notice | null>(null);
  const [undoing, setUndoing] = useState<{ notice: Extract<Notice, { type: "saved" }>; working: boolean } | null>(null);
  const [stuckHeight, setStuckHeight] = useState(0);
  const [barFits, setBarFits] = useState(true);
  const [barHeight, setBarHeight] = useState(0);
  const phone = usePhoneLayout();
  const keyboardOpen = useKeyboardOpen();

  const reference = useReferenceData();
  const balances = useAsyncData(me.user_id, () => loadBalances(me.user_id));
  useCatalogChanges(balances.reload);
  const summary = useAsyncData(`${account.id}:${today}`, () => getTodaySummary(account.id));
  const book = useAsyncData(`${account.id}:${month}:${showVoided}`, () => loadBook(account.id, from, bounds.to, showVoided));
  const proposals = useAsyncData(me.user_id, () =>
    me.role === "staff" ? listChangeRequests({ status: "pending", requested_by: me.user_id, limit: 200 }) : Promise.resolve(null),
  );
  const outbox = useOutbox(me.user_id);

  const loadedAt = useRef(0);
  const reloadAll = () => {
    loadedAt.current = Date.now();
    balances.reload();
    summary.reload();
    book.reload();
    proposals.reload();
  };
  useReloadOnSync(() => {
    setNotice((current) => (current?.type === "plain" && current.clearOnSync ? null : current));
    reloadAll();
  });

  const reloadLatest = useRef(reloadAll);
  useEffect(() => {
    reloadLatest.current = reloadAll;
  });
  useEffect(() => {
    loadedAt.current = Date.now();
    const onVisible = () => {
      if (document.visibilityState === "visible" && navigator.onLine && Date.now() - loadedAt.current > STALE_AFTER_MS) reloadLatest.current();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
  }, []);

  const entryLayer = useLayer<EntryRequest>();
  const detailLayer = useLayer<{ kind: EntryKind; id: string }>();
  const proposalLayer = useLayer<ChangeRequestListRow>();
  const outboxLayer = useLayer<OutboxItem>();

  const shownBook = book.data ?? book.previous;
  const entries = shownBook?.ok ? shownBook.data : null;
  const lines = useMemo<LedgerLine[]>(() => {
    const ledger = entries ? entries.rows.map(entryLine) : [];
    const sent = proposals.data?.ok && proposals.data.data ? proposals.data.data : [];
    const proposed = sent.filter((request) => request.request_type === "create" && request.entry_account_id === account.id).map(proposalLine);
    const unsent = (outbox ?? []).filter((item) => accountOfItem(item) === account.id).map((item) => outboxLine(item, me.name));
    // Unconfirmed entries show on the current month so a fresh proposal is never out of sight.
    const pinned = [...proposed, ...unsent].filter((line) => month === currentMonth || monthOf(line.date) === month);
    return [...ledger, ...pinned];
  }, [entries, proposals.data, outbox, account.id, me.name, month, currentMonth]);

  const categories = useMemo(() => categoryOptions(lines), [lines]);
  const effectiveFilters = useMemo<LedgerFilters>(() => {
    const categoryId = categories.some((option) => option.value === filters.categoryId) ? filters.categoryId : "";
    const rincian = rincianOptions(lines, categoryId);
    const subcategoryId = rincian.some((option) => option.value === filters.subcategoryId) ? filters.subcategoryId : "";
    return { ...filters, categoryId, subcategoryId };
  }, [categories, lines, filters]);
  const rincian = useMemo(() => rincianOptions(lines, effectiveFilters.categoryId), [lines, effectiveFilters.categoryId]);
  const shown = useMemo(
    () => orderLines(lines.filter((line) => matchesFilters(line, effectiveFilters)), sort),
    [lines, effectiveFilters, sort],
  );

  const balance = balances.data?.ok ? (balances.data.data.accounts.find((item) => item.id === account.id)?.balance ?? null) : null;
  const filtering = activeFilterCount(effectiveFilters, showVoided) > 0 || effectiveFilters.search.trim() !== "";

  const { holderRef, remember } = useScrollHold<HTMLElement>(book.data);
  const changeMonth = (next: string) => {
    remember();
    router.replace(kasHref(account.id, next), { scroll: false });
  };
  const stickyHeaderTop = stuckHeight > 0 ? `calc(var(--shell-top, 0px) + ${stuckHeight}px)` : undefined;
  const barClearance = stuckHeight > 0 ? ({ "--bar-clearance": `calc(var(--shell-top, 0px) + ${stuckHeight}px + 1rem)` } as CSSProperties) : undefined;
  const handleStuckHeight = useCallback((height: number) => setStuckHeight(height), []);
  const openEntry = (kind: EntryKind) => entryLayer.show({ kind, repair: null });
  const bottomBar = phone && barFits && !keyboardOpen;

  // Lifts the toast above the fixed bottom bar.
  useEffect(() => {
    document.documentElement.style.setProperty("--toast-lift", `${bottomBar ? barHeight : 0}px`);
    return () => {
      document.documentElement.style.removeProperty("--toast-lift");
    };
  }, [bottomBar, barHeight]);

  // Once text no longer fits the bottom bar it is replaced; a changed window size deserves a fresh try.
  useEffect(() => {
    const retry = () => setBarFits(true);
    window.addEventListener("resize", retry);
    return () => window.removeEventListener("resize", retry);
  }, []);
  const plain = (message: string, tone: BannerTone = "success", clearOnSync = false) => {
    if (tone === "success") {
      setNotice(null);
      toast.success(message);
    } else {
      setNotice({ type: "plain", tone, message, clearOnSync });
    }
  };

  const handleEntryDone = (outcome: EntryOutcome, carryOver: Partial<FormValues>) => {
    entryLayer.hide();
    reloadAll();
    if (outcome.type === "saved") setNotice({ type: "saved", outcome, carryOver });
    else if (outcome.type === "proposed") plain("Pengajuan terkirim. Menunggu persetujuan manager.");
    else {
      plain(
        outcome.reason === "session"
          ? "Sesi Anda berakhir. Catatan disimpan di HP dan akan terkirim setelah Anda masuk lagi."
          : "Disimpan di HP. Akan terkirim otomatis saat internet kembali.",
        "info",
        true,
      );
    }
  };

  const undo = async () => {
    if (!undoing) return;
    const { outcome } = undoing.notice;
    if (!navigator.onLine) {
      setUndoing(null);
      plain(NEEDS_INTERNET, "danger");
      return;
    }
    setUndoing({ ...undoing, working: true });
    const result = await voidEntry({ kind: outcome.kind, id: outcome.id, expected_version: outcome.version, reason: UNDO_REASON });
    setUndoing(null);
    if (result.ok) {
      plain("Catatan dihapus.");
      reloadAll();
    } else {
      plain(result.error.message, "danger");
    }
  };

  const openLine = (line: LedgerLine) => {
    if (line.source === "entry") detailLayer.show({ kind: line.kind, id: line.row.id });
    else if (line.source === "proposal") proposalLayer.show(line.request);
    else outboxLayer.show(line.item);
  };

  const canChange = (line: LedgerLine) => (line.source === "entry" ? entryRights(line.row, me, today).change : line.source === "outbox");

  const bookResult = book.data;
  const filterFields = {
    filters: effectiveFilters,
    onChange: (patch: Partial<LedgerFilters>) => setFilters({ ...effectiveFilters, ...patch }),
    showVoided,
    onShowVoided: setShowVoided,
    categories,
    rincian,
    activeCount: activeFilterCount(effectiveFilters, showVoided),
  };

  // Staff see only the current balance of their kas, never period totals.
  const monthFigures = me.role === "manager" && entries && (
    <div className="@container">
      <p className="grid grid-cols-1 gap-x-4 gap-y-1 text-base text-ink @min-[22rem]:grid-cols-2 sm:flex sm:flex-wrap sm:gap-x-2">
        <MonthFigure label="Saldo awal" value={entries.opening} />
        <MonthFigure label="Masuk" value={entries.total_in} separated />
        <MonthFigure label="Keluar" value={entries.total_out} separated />
        <MonthFigure label="Saldo akhir" value={entries.closing} separated />
      </p>
    </div>
  );

  return (
    <div
      className={`flex flex-col gap-2 md:gap-4 ${KEEP_CLEAR_OF_BAR}`}
      style={{ ...barClearance, paddingBottom: bottomBar ? barHeight : undefined }}
    >
      <KasHeader accountId={account.id} month={month} name={account.name} isDefault={account.is_default} balances={balances} />
      <TodayStrip today={today} summary={summary} />

      {notice && (
        <Banner tone={notice.type === "saved" ? "success" : notice.tone} dismiss={{ label: "Tutup", onClick: () => setNotice(null) }}>
          {notice.type === "saved" ? (
            <div className="flex flex-col items-start gap-2">
              <p className="font-bold [overflow-wrap:anywhere]">{notice.outcome.text}</p>
              <div className="flex flex-wrap gap-2">
                <Button variant="secondary" onClick={() => setUndoing({ notice, working: false })}>
                  Hapus catatan
                </Button>
                <Button
                  variant="secondary"
                  onClick={() => entryLayer.show({ kind: notice.outcome.kind, repair: null, carryOver: notice.carryOver })}
                >
                  Catat lagi
                </Button>
              </div>
            </div>
          ) : (
            notice.message
          )}
        </Banner>
      )}

      <StickyToolbar
        onStuckHeight={handleStuckHeight}
        summary={
          <>
            <span className="font-bold [overflow-wrap:anywhere]">{account.name}</span>
            {balance !== null && (
              <span className="[overflow-wrap:anywhere]">
                · Saldo <strong className="tabular-nums">{formatIDR(balance)}</strong>
              </span>
            )}
          </>
        }
      >
        {phone ? (
          <div className="flex flex-col gap-2">
            <MonthNavigator compact value={month} onChange={changeMonth} min={minMonth} max={currentMonth} />
            {!barFits && <InlineEntryActions onOpen={openEntry} />}
          </div>
        ) : (
          <div className="flex flex-col gap-3">
            <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
              <MonthNavigator value={month} onChange={changeMonth} min={minMonth} max={currentMonth} />
              <SearchField value={filters.search} onChange={(search) => setFilters({ ...effectiveFilters, search })} />
            </div>
            <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-3">
              <div className="[&_label>span]:px-3">
                <KindSegments value={effectiveFilters.kind} onChange={(kind) => setFilters({ ...effectiveFilters, kind })} />
              </div>
              <InlineEntryActions onOpen={openEntry} />
            </div>
          </div>
        )}
      </StickyToolbar>

      <section ref={holderRef} aria-labelledby="catatan-bulan" className="flex flex-col gap-3">
        <h2 id="catatan-bulan" className="sr-only">
          Catatan {formatMonthYear(month)}
        </h2>
        {me.role === "staff" && (
          <p className="text-base text-ink-soft">Menampilkan 7 hari terakhir, sejak {formatDate(me.window_start)}.</p>
        )}
        {!phone && monthFigures}

        {phone && (
          <PhoneLedgerFilters
            {...filterFields}
            sort={sort}
            onSortChange={setSort}
            search={
              <SearchField
                className="min-w-0 flex-1 basis-36 sm:flex-none"
                value={filters.search}
                onChange={(search) => setFilters({ ...effectiveFilters, search })}
              />
            }
          />
        )}

        {bookResult && !bookResult.ok && (
          <Banner tone="danger" title="Catatan belum bisa dimuat" action={{ label: "Coba lagi", onClick: book.reload }}>
            {bookResult.error.message}
          </Banner>
        )}

        <LedgerTable
          lines={shown}
          caption={`Catatan ${account.name}, ${formatMonthYear(month)}`}
          loading={book.loading && !book.previous}
          busy={book.loading && Boolean(book.previous)}
          stickyHeaderTop={stickyHeaderTop}
          sort={sort}
          onSortChange={setSort}
          empty={
            <EmptyState
              title={filtering ? "Tidak ada catatan yang cocok." : "Belum ada catatan di bulan ini."}
              description={filtering ? "Ubah atau kosongkan saringan di atas." : undefined}
            />
          }
          canChange={canChange}
          onOpen={openLine}
          toolbar={phone ? undefined : <DesktopLedgerFilters {...filterFields} />}
        />
        {phone && monthFigures}
      </section>

      {bottomBar && <BottomEntryActions onOpen={openEntry} onFit={setBarFits} onHeight={setBarHeight} />}

      {entryLayer.nonce > 0 && entryLayer.data && (
        <EntryDialog
          key={`entry-${entryLayer.nonce}`}
          open={entryLayer.open}
          kind={entryLayer.data.kind}
          accountId={account.id}
          accountName={account.name}
          today={today}
          reference={reference}
          balance={balance}
          carryOver={entryLayer.data.carryOver}
          repair={entryLayer.data.repair}
          onClose={entryLayer.hide}
          onDone={handleEntryDone}
        />
      )}

      {detailLayer.nonce > 0 && detailLayer.data && (
        <DetailDialog
          key={`detail-${detailLayer.nonce}`}
          open={detailLayer.open}
          target={detailLayer.data}
          reference={reference.data?.ok ? reference.data.data : null}
          today={today}
          onClose={detailLayer.hide}
          onChanged={(message) => {
            if (message) {
              detailLayer.hide();
              plain(message);
            }
            reloadAll();
          }}
        />
      )}

      {proposalLayer.nonce > 0 && proposalLayer.data && (
        <ProposalDialog
          key={`proposal-${proposalLayer.nonce}`}
          open={proposalLayer.open}
          request={proposalLayer.data}
          onClose={proposalLayer.hide}
          onWithdrawn={() => {
            proposalLayer.hide();
            plain("Pengajuan ditarik.");
            reloadAll();
          }}
        />
      )}

      {outboxLayer.nonce > 0 && outboxLayer.data && (
        <OutboxDialog
          key={`outbox-${outboxLayer.nonce}`}
          open={outboxLayer.open}
          item={outboxLayer.data}
          onClose={outboxLayer.hide}
          onRepair={(item) => {
            outboxLayer.hide();
            entryLayer.show({ kind: item.kind, repair: item });
          }}
        />
      )}

      <ConfirmDialog
        open={undoing !== null}
        title="Hapus catatan ini?"
        confirmLabel="Hapus catatan"
        variant="danger"
        loading={undoing?.working ?? false}
        loadingLabel="Menghapus…"
        onConfirm={() => void undo()}
        onDismiss={() => setUndoing(null)}
      >
        {DELETE_CONSEQUENCE}
      </ConfirmDialog>
    </div>
  );
}
