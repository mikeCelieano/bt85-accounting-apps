"use client";

import dynamic from "next/dynamic";
import { ArrowDown, ArrowUp, Equal, Minus, type LucideIcon } from "lucide-react";
import { useId, useMemo, useState, type ReactNode } from "react";
import { Badge, Button, cn, DataTable, EmptyState, PageHeader, Skeleton, SummaryStrip } from "@/components/ui";
import {
  fail,
  getDashboard,
  type AccountBalance,
  type Dashboard,
  type EmployeeTotal,
  type ItemTotal,
  type Kpis,
  type SubcategoryTotal,
} from "@/lib/api";
import { useMe } from "@/lib/auth";
import { formatDate, formatIDR } from "@/lib/format";
import { describeChange, percent, ratio, type Direction } from "../numbers";
import { PeriodPicker, usePeriodState } from "../period-picker";
import { REPORT_PRESETS } from "../period";
import { BoldFigures, ErrorBanner, Section } from "../ui";
import { useApi } from "../use-api";
import { BarList, ChartCard, type BarItem } from "./chart-card";
import type { WaterfallStep } from "./charts";
import { useFullReportDownload } from "./full-report-download";
import { buildInsights, netMargin } from "./insights";
import { trendPoints, weekdayAverages } from "./trend";

const chartLoading = () => <Skeleton className="h-[340px] w-full" />;
const TrendChart = dynamic(() => import("./charts").then((module) => module.TrendChart), { ssr: false, loading: chartLoading });
const WaterfallChart = dynamic(() => import("./charts").then((module) => module.WaterfallChart), { ssr: false, loading: chartLoading });

const SALES_TO_LABEL = "Sales TO (total)";
const ARROWS: Record<Direction, LucideIcon> = { up: ArrowUp, down: ArrowDown, same: Equal, none: Minus };

const COMPARED_WITH = " dari periode sebelumnya";

function KpiTile({
  label,
  current,
  previous,
  goodWhenUp,
  margin,
}: {
  label: string;
  current: number;
  previous: number;
  goodWhenUp: boolean;
  margin?: { label: string; now: number | null; before: number | null };
}) {
  const change = describeChange(current, previous);
  const Arrow = ARROWS[change.direction];
  const good = change.direction === "up" ? goodWhenUp : !goodWhenUp;
  const tone = change.direction === "up" || change.direction === "down" ? (good ? "text-masuk" : "text-keluar") : "text-ink-soft";
  // The page description says every figure is compared with the previous period, so the tile only repeats it for screen readers.
  const trimmed = change.text.endsWith(COMPARED_WITH);
  return (
    <div className="grid min-w-0 grid-cols-[auto_minmax(0,1fr)] items-baseline gap-x-3 px-3 py-2">
      <dt className="text-base text-ink-soft">
        {label}
        {current < 0 && (
          <>
            {" "}
            <Badge tone="danger">Rugi</Badge>
          </>
        )}
      </dt>
      <dd className="order-3 col-span-2 text-2xl font-bold tabular-nums text-ink [overflow-wrap:anywhere]">{formatIDR(current)}</dd>
      <dd className={cn("order-2 flex items-start justify-end gap-1.5 text-right text-base font-bold", tone)}>
        <Arrow aria-hidden className="mt-1 size-4 shrink-0" />
        <span>
          {trimmed ? change.text.slice(0, -COMPARED_WITH.length) : change.text}
          {trimmed && <span className="sr-only">{COMPARED_WITH}</span>}
        </span>
      </dd>
      {margin && margin.now !== null && (
        <dd className="order-4 col-span-2 text-base text-ink-soft">
          {margin.label}: <span className="font-bold">{percent(margin.now)}%</span>
          {margin.before !== null && ` (sebelumnya ${percent(margin.before)}%)`}
        </dd>
      )}
    </div>
  );
}

function waterfallSteps(k: Kpis): WaterfallStep[] {
  const other = k.other_income - k.other_expense;
  const afterGross = k.gross_profit;
  const afterOpex = afterGross - k.opex;
  const span = (a: number, b: number): [number, number] => [Math.min(a, b), Math.max(a, b)];
  return [
    { key: "revenue", label: "Pendapatan", tone: "total", range: span(0, k.revenue), value: k.revenue },
    { key: "cogs", label: "− HPP (Pembelian)", tone: "down", range: span(k.revenue, afterGross), value: k.cogs },
    { key: "gross", label: "Laba Kotor", tone: "total", range: span(0, afterGross), value: afterGross },
    { key: "opex", label: "− Biaya Operasional", tone: "down", range: span(afterGross, afterOpex), value: k.opex },
    ...(other === 0
      ? []
      : [{ key: "other", label: other > 0 ? "+ Lain-lain" : "− Lain-lain", tone: other > 0 ? ("up" as const) : ("down" as const), range: span(afterOpex, afterOpex + other), value: Math.abs(other) }]),
    { key: "net", label: "Laba Bersih", tone: "total", range: span(0, k.net_profit), value: k.net_profit },
  ];
}

function topWithRest(items: SubcategoryTotal[], limit: number): BarItem[] {
  const top = items.slice(0, limit).map((item) => ({ key: item.subcategory_id, label: item.name, value: item.amount }));
  const rest = items.slice(limit);
  if (rest.length === 0) return top;
  return [...top, { key: "rest", label: `Rincian lain (${rest.length})`, value: rest.reduce((sum, item) => sum + item.amount, 0) }];
}

function barRows(items: BarItem[], total: number): ReactNode[][] {
  return items.map((item) => {
    const base = item.nested?.total ?? total;
    return [item.nested ? `${item.nested.totalLabel}: ${item.label}` : item.label, formatIDR(item.value), `${percent(base > 0 ? item.value / base : 0)}%`];
  });
}

const SHARE_COLUMNS = (valueHeader: string) => [
  { header: "Nama" },
  { header: valueHeader, numeric: true },
  { header: "Bagian", numeric: true },
];

const INSIGHTS_SHOWN = 3;

function Insights({ dashboard }: { dashboard: Dashboard }) {
  const insights = useMemo(() => buildInsights(dashboard), [dashboard]);
  const [showAll, setShowAll] = useState(false);
  const listId = useId();
  const visible = showAll ? insights : insights.slice(0, INSIGHTS_SHOWN);
  return (
    <Section
      title="Yang perlu Anda tahu"
      actions={
        insights.length > INSIGHTS_SHOWN && (
          <Button variant="ghost" size="sm" aria-expanded={showAll} aria-controls={listId} onClick={() => setShowAll((open) => !open)} className="-my-[6px] -mr-[10px] shrink-0">
            {showAll ? "Lihat lebih sedikit" : "Lihat semua"}
          </Button>
        )
      }
    >
      {insights.length === 0 ? (
        <p className="text-base text-ink-soft">Belum ada cukup catatan pada periode ini untuk dibandingkan.</p>
      ) : (
        <ul id={listId} className="flex list-disc flex-col gap-1.5 pl-5 text-ink-soft marker:text-ink-soft">
          {visible.map((insight) => (
            <li key={insight.id}>
              <BoldFigures text={insight.text} />
            </li>
          ))}
        </ul>
      )}
    </Section>
  );
}

function Charts({ dashboard }: { dashboard: Dashboard }) {
  const { kpis, series, breakdowns, balances, period } = dashboard;
  const employeeRows = dashboard.by_employee ?? [];
  const itemRows = dashboard.purchase_by_item ?? [];
  const current = kpis.current;
  const trend = useMemo(() => trendPoints(series), [series]);
  const steps = useMemo(() => waterfallSteps(current), [current]);

  const categoryCode = (id: string) => [...breakdowns.inflow_by_category, ...breakdowns.outflow_by_category].find((item) => item.category_id === id)?.code;
  const revenueCategories = breakdowns.inflow_by_category.filter((item) => item.report_group === "revenue");
  const sources: BarItem[] = [];
  for (const category of revenueCategories) {
    if (category.code === "SALES_TO") {
      sources.push({ key: category.category_id, label: SALES_TO_LABEL, value: category.amount });
      continue;
    }
    for (const sub of breakdowns.inflow_by_subcategory.filter((item) => item.category_id === category.category_id)) {
      sources.push({ key: sub.subcategory_id, label: sub.name, value: sub.amount });
    }
  }
  sources.sort((a, b) => b.value - a.value);

  const sales: BarItem[] = breakdowns.sales_by.map((item) => ({ key: item.subcategory_id, label: item.name, value: item.amount }));
  const salesTotal = sales.reduce((sum, item) => sum + item.value, 0);
  const salesNested: BarItem[] = sales.map((item) => ({ ...item, nested: { total: salesTotal, totalLabel: "Sales TO" } }));
  const salesAt = sources.findIndex((item) => item.label === SALES_TO_LABEL);
  const sourceItems: BarItem[] =
    salesAt >= 0
      ? [...sources.slice(0, salesAt + 1), ...salesNested, ...sources.slice(salesAt + 1)]
      : salesNested.length > 0
        ? [...sources, { key: "sales-to", label: SALES_TO_LABEL, value: salesTotal }, ...salesNested]
        : sources;
  const sourcesTakeaway = [
    sources[0] && current.revenue > 0 ? `${sources[0].label} adalah sumber terbesar: ${percent(sources[0].value / current.revenue)}% dari Pendapatan.` : "Belum ada Pendapatan pada periode ini.",
    sales[0] && salesTotal > 0 ? `${sales[0].label} menyumbang ${percent(sales[0].value / salesTotal)}% dari Sales TO.` : null,
  ]
    .filter(Boolean)
    .join(" ");

  const purchaseItems = topWithRest(
    breakdowns.outflow_by_subcategory.filter((item) => categoryCode(item.category_id) === "PURCHASE"),
    5,
  );
  const operationalItems = topWithRest(
    breakdowns.outflow_by_subcategory.filter((item) => categoryCode(item.category_id) === "OPERATIONAL"),
    5,
  );
  const purchaseTotal = purchaseItems.reduce((sum, item) => sum + item.value, 0);
  const operationalTotal = operationalItems.reduce((sum, item) => sum + item.value, 0);

  const weekdays = weekdayAverages(series);
  const busiest = weekdays.reduce((top, day) => (day.average > top.average ? day : top), weekdays[0]);
  const weekdayItems: BarItem[] = weekdays.map((day) => ({ key: String(day.index), label: day.name, value: day.average }));

  const bestPoint = trend.points.reduce((top, point) => (point.revenue > top.revenue ? point : top), trend.points[0]);
  const worstProfit = trend.points.reduce((low, point) => (point.net_profit < low.net_profit ? point : low), trend.points[0]);
  const netShare = ratio(current.net_profit, current.revenue);
  const totalBalance = balances.reduce((sum, account) => sum + account.balance, 0);

  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <ChartCard
        wide
        title="Dari Pendapatan ke Laba Bersih"
        takeaway={
          netShare === null
            ? "Belum ada Pendapatan pada periode ini."
            : `Dari setiap ${formatIDR(100)} Pendapatan, sekitar ${formatIDR(Math.round(netShare * 100))} menjadi Laba Bersih.`
        }
        caption="Langkah dari Pendapatan sampai Laba Bersih"
        columns={[{ header: "Langkah" }, { header: "Jumlah", numeric: true }]}
        rows={steps.map((step) => [step.label, formatIDR(step.tone === "down" ? -step.value : step.value)])}
      >
        <WaterfallChart steps={steps} />
      </ChartCard>

      <ChartCard
        wide
        title="Tren"
        takeaway={`Pendapatan tertinggi: ${bestPoint.title} (${formatIDR(bestPoint.revenue)}). Laba Bersih terendah: ${worstProfit.title} (${formatIDR(worstProfit.net_profit)}).`}
        caption={`Pendapatan dan Laba Bersih per ${trend.granularity}`}
        columns={[{ header: trend.granularity === "hari" ? "Tanggal" : trend.granularity === "minggu" ? "Minggu" : "Bulan" }, { header: "Pendapatan", numeric: true }, { header: "Laba Bersih", numeric: true }]}
        rows={trend.points.map((point) => [point.title, formatIDR(point.revenue), formatIDR(point.net_profit)])}
      >
        <TrendChart points={trend.points} />
      </ChartCard>

      <ChartCard
        tall
        title="Sumber pendapatan"
        takeaway={sourcesTakeaway}
        caption="Pendapatan menurut sumbernya. Untuk nama sales, bagian dihitung dari total Sales TO."
        columns={SHARE_COLUMNS("Pendapatan")}
        rows={barRows(sourceItems, current.revenue)}
      >
        <BarList items={sourceItems} total={current.revenue} totalLabel="Pendapatan" />
      </ChartCard>

      <ChartCard
        title="Pembelian terbesar"
        takeaway={purchaseItems[0] ? `${purchaseItems[0].label} adalah pembelian terbesar: ${percent(purchaseItems[0].value / purchaseTotal)}% dari HPP.` : "Belum ada pembelian pada periode ini."}
        caption="Lima rincian pembelian terbesar"
        columns={SHARE_COLUMNS("Pembelian")}
        rows={barRows(purchaseItems, purchaseTotal)}
      >
        <BarList items={purchaseItems} total={purchaseTotal} totalLabel="HPP" />
      </ChartCard>

      <ChartCard
        title="Biaya operasional terbesar"
        takeaway={operationalItems[0] ? `${operationalItems[0].label} adalah biaya terbesar: ${percent(operationalItems[0].value / operationalTotal)}% dari Biaya Operasional.` : "Belum ada biaya operasional pada periode ini."}
        caption="Lima rincian biaya operasional terbesar"
        columns={SHARE_COLUMNS("Biaya")}
        rows={barRows(operationalItems, operationalTotal)}
      >
        <BarList items={operationalItems} total={operationalTotal} totalLabel="Biaya Operasional" />
      </ChartCard>

      {series.length >= 14 && (
        <ChartCard
          wide
          title="Pola hari dalam seminggu"
          takeaway={busiest.average > 0 ? `${busiest.name} paling ramai: rata-rata Pendapatan ${formatIDR(busiest.average)} per hari.` : "Belum ada Pendapatan pada periode ini."}
          caption="Rata-rata Pendapatan per hari dalam seminggu"
          columns={[{ header: "Hari" }, { header: "Rata-rata Pendapatan", numeric: true }]}
          rows={weekdays.map((day) => [day.name, formatIDR(day.average)])}
        >
          <BarList items={weekdayItems} total={0} totalLabel="" showShare={false} />
        </ChartCard>
      )}

      {itemRows.length > 0 && (
        <Section title="Pembelian per barang" description="Pembelian yang dicatat per nama barang pada periode ini." className="lg:col-span-2">
          <DataTable<ItemTotal>
            caption="Pembelian setiap barang"
            columns={[
              { id: "item", header: "Nama barang", phone: "primary", cell: (row) => <span className="font-semibold">{row.item_name}</span> },
              { id: "subcategory", header: "Rincian", phone: "secondary", cell: (row) => row.subcategory_name },
              { id: "count", header: "Catatan", numeric: true, phone: "subAmount", cell: (row) => row.count },
              { id: "total", header: "Total", numeric: true, phone: "amount", cell: (row) => formatIDR(row.total) },
            ]}
            rows={itemRows}
            rowKey={(row) => row.item_id}
            footer={{
              count: itemRows.reduce((sum, row) => sum + row.count, 0),
              total: formatIDR(itemRows.reduce((sum, row) => sum + row.total, 0)),
            }}
          />
        </Section>
      )}

      {employeeRows.length > 0 && (
        <Section title="Pengeluaran per karyawan" description="Pengeluaran yang dicatat untuk karyawan pada periode ini." className="lg:col-span-2">
          <DataTable<EmployeeTotal>
            caption="Pengeluaran setiap karyawan"
            columns={[
              { id: "employee", header: "Karyawan", phone: "primary", cell: (row) => <span className="font-semibold">{row.employee_name}</span> },
              { id: "subcategory", header: "Rincian", phone: "secondary", cell: (row) => row.subcategory_name },
              { id: "count", header: "Jumlah catatan", numeric: true, phone: "subAmount", cell: (row) => row.count },
              { id: "total", header: "Total (IDR)", numeric: true, phone: "amount", cell: (row) => formatIDR(row.total) },
            ]}
            rows={employeeRows}
            rowKey={(row) => `${row.employee_id}:${row.subcategory_name}`}
            footer={{
              count: employeeRows.reduce((sum, row) => sum + row.count, 0),
              total: formatIDR(employeeRows.reduce((sum, row) => sum + row.total, 0)),
            }}
          />
        </Section>
      )}

      <Section title="Saldo kas" description={`Per ${formatDate(period.to)}. Total semua kas: ${formatIDR(totalBalance)}.`} className="lg:col-span-2">
        <DataTable<AccountBalance>
          caption="Saldo setiap kas"
          columns={[
            { id: "name", header: "Kas", phone: "primary", cell: (account) => <span className="font-semibold">{account.name}{!account.is_active && " (diarsipkan)"}</span> },
            { id: "balance", header: "Saldo", numeric: true, phone: "amount", cell: (account) => formatIDR(account.balance) },
          ]}
          rows={balances}
          rowKey={(account) => account.id}
        />
      </Section>
    </div>
  );
}

export function DashboardView() {
  const me = useMe();
  const state = usePeriodState("month", me.today);
  const { period, problem } = state;
  const key = `${period.from}|${period.to}|${problem ?? ""}`;

  const dashboard = useApi(() => (problem ? Promise.resolve(fail("invalid_range")) : getDashboard(period.from, period.to)), key);
  const download = useFullReportDownload({ from: period.from, to: period.to, disabled: Boolean(problem) });
  const data = dashboard.data;
  const k = data?.kpis.current;
  const p = data?.kpis.previous;

  return (
    <div>
      <PageHeader title="Dasbor" description="Angka usaha Anda, dibandingkan dengan periode sebelumnya." actions={download.actions} />
      <div className="flex flex-col gap-4">
        <div className="rounded-card border border-line bg-surface p-[16px]">
          <PeriodPicker legend="Periode dasbor" presets={REPORT_PRESETS} state={state} today={me.today} />
        </div>
        {download.status}

        {!problem && dashboard.state.status === "error" && <ErrorBanner error={dashboard.state.error} onRetry={dashboard.reload} />}
        {!problem && !data && dashboard.state.status === "loading" && (
          <div className="flex flex-col gap-4" aria-busy="true">
            <p className="text-base text-ink-soft">Memuat…</p>
            <Skeleton className="h-40 w-full" />
            <Skeleton className="h-64 w-full" />
          </div>
        )}

        {data && k && p && (
          <div className={cn("flex flex-col gap-4", dashboard.state.status === "loading" && "opacity-60")}>
            {k.total_inflow === 0 && k.total_outflow === 0 ? (
              <EmptyState title="Belum ada catatan pada periode ini" description="Pilih periode lain, atau catat pemasukan dan pengeluaran dari halaman kas." />
            ) : (
              <>
                <SummaryStrip label="Angka utama">
                  <KpiTile label="Pendapatan" current={k.revenue} previous={p.revenue} goodWhenUp />
                  <KpiTile
                    label="Laba Kotor"
                    current={k.gross_profit}
                    previous={p.gross_profit}
                    goodWhenUp
                    margin={{ label: "Margin Laba Kotor", now: k.gross_margin, before: p.gross_margin }}
                  />
                  <KpiTile
                    label="Laba Bersih"
                    current={k.net_profit}
                    previous={p.net_profit}
                    goodWhenUp
                    margin={{ label: "Margin Laba Bersih", now: netMargin(k), before: netMargin(p) }}
                  />
                </SummaryStrip>
                <SummaryStrip label="Pengeluaran utama">
                  <KpiTile label="HPP (Pembelian)" current={k.cogs} previous={p.cogs} goodWhenUp={false} />
                  <KpiTile label="Biaya Operasional" current={k.opex} previous={p.opex} goodWhenUp={false} />
                </SummaryStrip>
                <Insights dashboard={data} />
                <Charts dashboard={data} />
                <p className="text-base text-ink-soft">HPP dihitung dari total pembelian pada periode ini (aplikasi tidak mencatat stok).</p>
              </>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
