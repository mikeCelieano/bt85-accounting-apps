"use client";

import { ChevronDown, ChevronUp } from "lucide-react";
import { useId, useState } from "react";
import { Amount, Badge, Banner, Button, Skeleton, StatTile, SummaryStrip } from "@/components/ui";
import { KasExportButtons } from "@/features/manager/kas-export";
import type { AccountBalances, ApiResult, TodaySummary } from "@/lib/api";
import { formatDateLong, formatIDR, formatTime } from "@/lib/format";
import type { Loaded } from "./reference-data";
import type { AsyncData } from "./use-async";
import { usePhoneLayout } from "./viewport";

type HeaderProps = {
  accountId: string;
  /** `YYYY-MM`, the month shown below; managers can download it. */
  month: string;
  name: string;
  isDefault: boolean;
  balances: AsyncData<Loaded<AccountBalances>>;
};

export function KasHeader({ accountId, month, name, isDefault, balances }: HeaderProps) {
  const loaded = balances.data?.ok ? balances.data : null;
  const own = loaded?.data.accounts.find((account) => account.id === accountId);
  const active = loaded?.data.accounts.filter((account) => account.is_active) ?? [];
  const phone = usePhoneLayout();
  const exports = (
    <div className="empty:hidden">
      <KasExportButtons accountId={accountId} month={month} />
    </div>
  );
  const allKas = active.length > 1 && (
    <p className="text-base text-ink-soft">
      Semua kas: <span className="font-bold tabular-nums text-ink">{formatIDR(active.reduce((sum, account) => sum + account.balance, 0))}</span>
    </p>
  );

  return (
    <header className="flex flex-wrap items-center justify-between gap-x-6 gap-y-1 md:gap-y-2">
      <div className="flex min-w-0 flex-1 flex-wrap items-center justify-between gap-x-3 gap-y-0.5 md:flex-none md:justify-start">
        <h1 className="text-xl font-bold text-ink [overflow-wrap:anywhere] md:text-2xl">{name}</h1>
        {isDefault && !phone && <Badge tone="info">Kas utama</Badge>}
        {phone && exports}
        {phone && allKas}
      </div>
      <div className="flex min-w-0 flex-wrap items-end gap-x-5 gap-y-2 max-md:w-full md:justify-end">
        <div className="flex min-w-0 flex-col gap-0.5 md:items-end">
          {balances.loading ? (
            <Skeleton className="h-9 w-56" />
          ) : own ? (
            <p className="flex flex-wrap items-baseline gap-x-2">
              <span className="text-base font-semibold text-ink-soft">Saldo</span>
              <Amount value={own.balance} size="lg" />
            </p>
          ) : (
            <Banner tone="info" action={{ label: "Coba lagi", onClick: balances.reload }}>
              {balances.data?.ok === false ? balances.data.message : "Saldo belum bisa dimuat."}
            </Banner>
          )}
          {!phone && allKas}
          {loaded?.stale && <p className="text-base text-ink-soft">Terakhir diperbarui {formatTime(loaded.data.as_of)}</p>}
        </div>
        {!phone && exports}
      </div>
    </header>
  );
}

type TodayProps = {
  today: string;
  summary: AsyncData<ApiResult<TodaySummary>>;
};

export function TodayStrip({ today, summary }: TodayProps) {
  const [open, setOpen] = useState(false);
  const detailId = useId();
  const headingId = useId();
  const result = summary.data;
  const data = result?.ok ? result.data : null;
  const dateText = formatDateLong(data?.date ?? today);

  return (
    <section aria-labelledby={headingId} className="@container flex flex-col gap-2">
      <div className="flex flex-wrap items-center gap-x-6 gap-y-0.5">
        <h2 id={headingId} className="order-1 flex-1 text-base font-bold text-ink @min-[56rem]:flex-none md:text-lg">
          Setoran hari ini<span className="max-md:hidden"> · {dateText}</span>
        </h2>
        {data && (
          <Button
            variant="ghost"
            size="sm"
            icon={open ? ChevronUp : ChevronDown}
            aria-expanded={open}
            aria-controls={detailId}
            onClick={() => setOpen((value) => !value)}
            className="order-2 -mr-2.5 @min-[56rem]:order-3 @min-[56rem]:ml-auto"
          >
            {open ? "Sembunyikan rincian" : "Lihat rincian"}
          </Button>
        )}
        {summary.loading ? (
          <Skeleton className="order-3 h-6 basis-full @min-[56rem]:order-2 @min-[56rem]:basis-96" />
        ) : !data ? (
          <div className="order-3 basis-full">
            <Banner tone="info" action={{ label: "Coba lagi", onClick: summary.reload }}>
              {result && !result.ok ? result.error.message : "Setoran hari ini belum bisa dimuat."}
            </Banner>
          </div>
        ) : (
          // Side by side only while an amount fits its column (7.5em holds IDR 999,999,999.00); large text stacks them.
          <dl className="order-3 grid basis-full grid-cols-[repeat(auto-fit,minmax(min(100%,7.5em),1fr))] gap-x-3 text-base @min-[56rem]:order-2 @min-[56rem]:flex @min-[56rem]:basis-auto @min-[56rem]:gap-x-6">
            <div className="flex min-w-0 flex-col @min-[56rem]:flex-row @min-[56rem]:gap-2">
              <dt className="text-ink-soft">Pendapatan</dt>
              <dd className="font-bold tabular-nums text-masuk">{formatIDR(data.pendapatan)}</dd>
            </div>
            <div className="flex min-w-0 flex-col @min-[56rem]:flex-row @min-[56rem]:gap-2">
              <dt className="text-ink-soft">Pengeluaran</dt>
              <dd className="font-bold tabular-nums text-keluar">{formatIDR(data.pengeluaran)}</dd>
            </div>
          </dl>
        )}
      </div>

      {data && (
        <div id={detailId} hidden={!open} className="flex flex-col gap-2">
          <p className="text-base text-ink-soft md:hidden">{dateText}</p>
          <SummaryStrip label="Setoran hari ini">
            <StatTile
              label="Pendapatan"
              amount={data.pendapatan}
              tone="in"
              hint={`Setoran ${formatIDR(data.setoran)} + In-Out ${formatIDR(data.in_out)}`}
            />
            <StatTile label="Pengeluaran" amount={data.pengeluaran} tone="out" />
            <StatTile label="Saldo setoran akhir" amount={data.saldo_akhir} />
          </SummaryStrip>
          {data.by_source.length === 0 ? (
            <p className="text-base text-ink-soft">Belum ada setoran hari ini.</p>
          ) : (
            <ul className="divide-y divide-line rounded-card border border-line bg-surface">
              {data.by_source.map((source) => (
                <li key={source.subcategory_id} className="flex flex-wrap items-baseline justify-between gap-x-3 px-3 py-2 text-base">
                  <span className="min-w-0 [overflow-wrap:anywhere]">{source.label}</span>
                  <span className="font-bold tabular-nums">{formatIDR(source.amount)}</span>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </section>
  );
}
