"use client";

import dynamic from "next/dynamic";
import { useMemo, type ReactNode } from "react";
import { Badge, cn, DataTable, EmptyState, PageHeader, Skeleton, SummaryStrip } from "@/components/ui";
import { fail, getDashboard, type AccountBalance, type Dashboard, type DateRange, type EmployeeTotal, type Kpis } from "@/lib/api";
import { useMe } from "@/lib/auth";
import { formatDate, formatIDR } from "@/lib/format";
import { percent, ratio } from "../numbers";
import { PeriodPicker, usePeriodState } from "../period-picker";
import { ErrorBanner } from "../ui";
import { useApi } from "../use-api";
import { BreakdownSection } from "./breakdown-section";
import { BarList, ChartCard, type BarItem } from "./chart-card";
import { ChangeNote } from "./change";
import type { WaterfallStep } from "./charts";
import { useFullReportDownload } from "./full-report-download";
import { netMargin } from "./kpi";
import { useClearDrill } from "./drill-state";
import { SalesCard } from "./sales-card";
import { TableSection } from "./table-section";
import { trendPoints, weekdayAverages } from "./trend";

const chartLoading = () => <Skeleton className="h-[340px] w-full" />;
const TrendChart = dynamic(() => import("./charts").then((module) => module.TrendChart), { ssr: false, loading: chartLoading });
const WaterfallChart = dynamic(() => import("./charts").then((module) => module.WaterfallChart), { ssr: false, loading: chartLoading });

function KpiTile({
  label,
  current,
  previous,
  goodWhenUp,
  margin,
}: {
  label: string;
  current: number;
  /** Absent when the period is not compared. */
  previous?: number;
  goodWhenUp: boolean;
  margin?: { label: string; now: number | null; before: number | null };
}) {
  return (
    // The change sits beside the label only when both fit; in a narrower tile it goes under the amount.
    <div className="@container grid min-w-0 grid-cols-[minmax(min-content,1fr)_auto] content-start items-baseline gap-x-3 px-3 py-2">
      <dt className="col-start-1 row-start-1 text-base text-ink-soft">
        {label}
        {current < 0 && (
          <>
            {" "}
            <Badge tone="danger">Rugi</Badge>
          </>
        )}
      </dt>
      <dd className="col-span-2 row-start-2 text-2xl font-bold tabular-nums text-ink [overflow-wrap:anywhere]">{formatIDR(current)}</dd>
      {previous !== undefined && (
        <dd className="col-span-2 row-start-3 @min-[20rem]:col-span-1 @min-[20rem]:col-start-2 @min-[20rem]:row-start-1 @min-[20rem]:text-right">
          <ChangeNote current={current} previous={previous} goodWhenUp={goodWhenUp} className="@min-[20rem]:justify-end" />
        </dd>
      )}
      {margin && margin.now !== null && (
        <dd className="col-span-2 row-start-4 text-base text-ink-soft">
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

function barRows(items: BarItem[], total: number): ReactNode[][] {
  return items.map((item) => [item.label, formatIDR(item.value), `${percent(total > 0 ? item.value / total : 0)}%`]);
}

const SHARE_COLUMNS = (valueHeader: string) => [
  { header: "Nama" },
  { header: valueHeader, numeric: true },
  { header: "Bagian", numeric: true },
];

function Charts({ dashboard, compare }: { dashboard: Dashboard; compare: DateRange | null }) {
  const { kpis, series, breakdowns, balances, period } = dashboard;
  const employeeRows = dashboard.by_employee ?? [];
  const current = kpis.current;
  const trend = useMemo(() => trendPoints(series), [series]);
  const steps = useMemo(() => waterfallSteps(current), [current]);

  const sources: BarItem[] = breakdowns.inflow_by_category
    .filter((item) => item.report_group === "revenue")
    .map((item) => ({ key: item.category_id, label: item.code === "SALES_TO" ? "Sales TO" : item.name, value: item.amount }))
    .sort((a, b) => b.value - a.value);
  const sourcesTakeaway = sources[0] && current.revenue > 0 ? `${sources[0].label} adalah sumber terbesar: ${percent(sources[0].value / current.revenue)}% dari Pendapatan.` : "Belum ada Pendapatan pada periode ini.";

  const weekdays = weekdayAverages(series);
  const showWeekdays = series.length >= 14;
  const busiest = weekdays.reduce((top, day) => (day.average > top.average ? day : top), weekdays[0]);
  const weekdayItems: BarItem[] = weekdays.map((day) => ({ key: String(day.index), label: day.name, value: day.average }));

  const bestPoint = trend.points.reduce((top, point) => (point.revenue > top.revenue ? point : top), trend.points[0]);
  const worstProfit = trend.points.reduce((low, point) => (point.net_profit < low.net_profit ? point : low), trend.points[0]);
  const netShare = ratio(current.net_profit, current.revenue);
  const totalBalance = balances.reduce((sum, account) => sum + account.balance, 0);

  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
      <ChartCard
        wide
        title="Dari Pendapatan ke Laba Bersih"
        takeaway={
          netShare === null
            ? "Belum ada Pendapatan pada periode ini."
            : `Dari setiap ${formatIDR(100)} Pendapatan, sekitar ${formatIDR(Math.round(netShare * 100))} menjadi Laba Bersih.`
        }
        caption="Langkah dari Pendapatan sampai Laba Bersih"
        columns={[{ header: "Langkah" }, { header: "Nominal", numeric: true }]}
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

      <BreakdownSection dashboard={dashboard} compare={compare} />

      <ChartCard
        wide={!showWeekdays}
        title="Sumber pendapatan"
        takeaway={sourcesTakeaway}
        caption="Pendapatan menurut kategorinya"
        columns={SHARE_COLUMNS("Pendapatan")}
        rows={barRows(sources, current.revenue)}
      >
        <BarList items={sources} total={current.revenue} totalLabel="Pendapatan" />
      </ChartCard>

      {showWeekdays && (
        <ChartCard
          title="Pola hari dalam seminggu"
          takeaway={busiest.average > 0 ? `${busiest.name} paling ramai: rata-rata Pendapatan ${formatIDR(busiest.average)} per hari.` : "Belum ada Pendapatan pada periode ini."}
          caption="Rata-rata Pendapatan per hari dalam seminggu"
          columns={[{ header: "Hari" }, { header: "Rata-rata Pendapatan", numeric: true }]}
          rows={weekdays.map((day) => [day.name, formatIDR(day.average)])}
        >
          <BarList items={weekdayItems} total={0} totalLabel="" showShare={false} />
        </ChartCard>
      )}

      {employeeRows.length > 0 && (
        <TableSection title="Pengeluaran per karyawan" description="Pengeluaran yang dicatat untuk karyawan pada periode ini." className="lg:col-span-2">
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
        </TableSection>
      )}

      <TableSection title="Saldo kas" description={`Per ${formatDate(period.to)}. Total semua kas: ${formatIDR(totalBalance)}.`} className="lg:col-span-2">
        <DataTable<AccountBalance>
          caption="Saldo setiap kas"
          columns={[
            { id: "name", header: "Kas", phone: "primary", cell: (account) => <span className="font-semibold">{account.name}{!account.is_active && " (diarsipkan)"}</span> },
            { id: "balance", header: "Saldo", numeric: true, phone: "amount", cell: (account) => formatIDR(account.balance) },
          ]}
          rows={balances}
          rowKey={(account) => account.id}
        />
      </TableSection>
    </div>
  );
}

export function DashboardView() {
  const me = useMe();
  const state = usePeriodState(me.today);
  const { period, comparison, problem } = state;
  const key = `${period.from}|${period.to}|${comparison?.from ?? ""}|${comparison?.to ?? ""}|${problem ?? ""}`;

  const dashboard = useApi(() => (problem ? Promise.resolve(fail("invalid_range")) : getDashboard(period.from, period.to, comparison)), key);
  const data = dashboard.data;
  const download = useFullReportDownload({ period, comparison, disabled: Boolean(problem), dashboard: data ?? null });
  const k = data?.kpis.current;
  const p = comparison && data ? data.kpis.previous : null;
  useClearDrill(Boolean(k && k.total_inflow === 0 && k.total_outflow === 0));

  return (
    <div>
      <PageHeader title="Dasbor" description="Angka usaha Anda untuk periode yang dipilih." actions={download.actions} />
      <div className="flex flex-col gap-4">
        <div className="rounded-card border border-line bg-surface p-[16px]">
          <PeriodPicker state={state} today={me.today} />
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

        {data && k && (
          <div className={cn("flex flex-col gap-4", dashboard.state.status === "loading" && "opacity-60")}>
            {k.total_inflow === 0 && k.total_outflow === 0 ? (
              <EmptyState title="Belum ada catatan pada periode ini" description="Pilih periode lain, atau catat pemasukan dan pengeluaran dari halaman kas." />
            ) : (
              <>
                <SummaryStrip label="Angka utama" wideTiles={3}>
                  <KpiTile label="Pendapatan" current={k.revenue} previous={p?.revenue} goodWhenUp />
                  <KpiTile
                    label="Laba Kotor"
                    current={k.gross_profit}
                    previous={p?.gross_profit}
                    goodWhenUp
                    margin={{ label: "Margin Laba Kotor", now: k.gross_margin, before: p ? p.gross_margin : null }}
                  />
                  <KpiTile
                    label="Laba Bersih"
                    current={k.net_profit}
                    previous={p?.net_profit}
                    goodWhenUp
                    margin={{ label: "Margin Laba Bersih", now: netMargin(k), before: p ? netMargin(p) : null }}
                  />
                </SummaryStrip>
                <SummaryStrip label="Pengeluaran utama" wideTiles={2}>
                  <KpiTile label="HPP (Pembelian)" current={k.cogs} previous={p?.cogs} goodWhenUp={false} />
                  <KpiTile label="Biaya Operasional" current={k.opex} previous={p?.opex} goodWhenUp={false} />
                </SummaryStrip>
                <SalesCard rows={data.sales_performance ?? []} compared={comparison !== null} />
                <Charts dashboard={data} compare={comparison} />
                <p className="text-base text-ink-soft">HPP dihitung dari total pembelian pada periode ini (aplikasi tidak mencatat stok).</p>
              </>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
