"use client";

import dynamic from "next/dynamic";
import { ArrowDown, ArrowUp, Equal, Minus, type LucideIcon } from "lucide-react";
import { useMemo, type ReactNode } from "react";
import { Badge, cn, DataTable, EmptyState, PageHeader, Skeleton, StatTile, SummaryStrip } from "@/components/ui";
import {
  fail,
  getDashboard,
  type AccountBalance,
  type Dashboard,
  type EmployeeTotal,
  type Kpis,
  type SubcategoryTotal,
} from "@/lib/api";
import { useMe } from "@/lib/auth";
import { formatDate, formatIDR } from "@/lib/format";
import { describeChange, percent, ratio, type Direction } from "../numbers";
import { PeriodPicker, usePeriodState } from "../period-picker";
import { REPORT_PRESETS } from "../period";
import { ErrorBanner, Section } from "../ui";
import { useApi } from "../use-api";
import { BarList, ChartCard, type BarItem } from "./chart-card";
import type { WaterfallStep } from "./charts";
import { FullReportDownload } from "./full-report-download";
import { buildInsights, netMargin } from "./insights";
import { trendPoints, weekdayAverages } from "./trend";

const chartLoading = () => <Skeleton className="h-[340px] w-full" />;
const TrendChart = dynamic(() => import("./charts").then((module) => module.TrendChart), { ssr: false, loading: chartLoading });
const WaterfallChart = dynamic(() => import("./charts").then((module) => module.WaterfallChart), { ssr: false, loading: chartLoading });

const ARROWS: Record<Direction, LucideIcon> = { up: ArrowUp, down: ArrowDown, same: Equal, none: Minus };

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
  return (
    <StatTile
      label={label}
      amount={current}
      size="lg"
      hint={
        <span className="flex flex-col gap-1">
          {current < 0 && (
            <span>
              <Badge tone="danger">Rugi</Badge>
            </span>
          )}
          <span className={cn("flex items-start gap-1.5 font-bold", tone)}>
            <Arrow aria-hidden className="mt-1 size-4 shrink-0" />
            <span>{change.text}</span>
          </span>
          {margin && margin.now !== null && (
            <span className="text-ink">
              <span className="font-bold">
                {margin.label}: {percent(margin.now)}%
              </span>
              {margin.before !== null && <span className="text-ink-soft"> (periode sebelumnya {percent(margin.before)}%)</span>}
            </span>
          )}
        </span>
      }
    />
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
  return items.map((item) => [item.label, formatIDR(item.value), `${percent(total > 0 ? item.value / total : 0)}%`]);
}

const SHARE_COLUMNS = (valueHeader: string) => [
  { header: "Nama" },
  { header: valueHeader, numeric: true },
  { header: "Bagian", numeric: true },
];

function Insights({ dashboard }: { dashboard: Dashboard }) {
  const insights = useMemo(() => buildInsights(dashboard), [dashboard]);
  return (
    <Section title="Yang perlu Anda tahu">
      {insights.length === 0 ? (
        <p className="text-base text-ink">Belum ada cukup catatan pada periode ini untuk dibandingkan.</p>
      ) : (
        <ul className="flex flex-col gap-2">
          {insights.map((insight) => (
            <li key={insight.id} className="text-base text-ink">
              {insight.text}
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
  const current = kpis.current;
  const trend = useMemo(() => trendPoints(series), [series]);
  const steps = useMemo(() => waterfallSteps(current), [current]);

  const categoryCode = (id: string) => [...breakdowns.inflow_by_category, ...breakdowns.outflow_by_category].find((item) => item.category_id === id)?.code;
  const revenueCategories = breakdowns.inflow_by_category.filter((item) => item.report_group === "revenue");
  const sources: BarItem[] = [];
  for (const category of revenueCategories) {
    if (category.code === "SALES_TO") {
      sources.push({ key: category.category_id, label: "Sales TO (total)", value: category.amount });
      continue;
    }
    for (const sub of breakdowns.inflow_by_subcategory.filter((item) => item.category_id === category.category_id)) {
      sources.push({ key: sub.subcategory_id, label: sub.name, value: sub.amount });
    }
  }
  sources.sort((a, b) => b.value - a.value);

  const sales: BarItem[] = breakdowns.sales_by.map((item) => ({ key: item.subcategory_id, label: item.name, value: item.amount }));
  const salesTotal = sales.reduce((sum, item) => sum + item.value, 0);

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
        title="Sumber pendapatan"
        takeaway={sources[0] && current.revenue > 0 ? `${sources[0].label} adalah sumber terbesar: ${percent(sources[0].value / current.revenue)}% dari Pendapatan.` : "Belum ada Pendapatan pada periode ini."}
        caption="Pendapatan menurut sumbernya"
        columns={SHARE_COLUMNS("Pendapatan")}
        rows={barRows(sources, current.revenue)}
      >
        <BarList items={sources} total={current.revenue} totalLabel="Pendapatan" />
      </ChartCard>

      <ChartCard
        title="Sales TO per sales"
        takeaway={sales[0] ? `${sales[0].label} menyumbang ${percent(sales[0].value / salesTotal)}% dari Sales TO.` : "Belum ada Sales TO pada periode ini."}
        caption="Sales TO menurut nama sales"
        columns={SHARE_COLUMNS("Sales TO")}
        rows={barRows(sales, salesTotal)}
      >
        <BarList items={sales} total={salesTotal} totalLabel="Sales TO" />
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
  const data = dashboard.data;
  const k = data?.kpis.current;
  const p = data?.kpis.previous;

  return (
    <div className="flex flex-col gap-4">
      <PageHeader title="Dasbor" description="Angka usaha Anda, dibandingkan dengan periode sebelumnya." />
      <div className="rounded-card border border-line bg-surface p-[16px]">
        <PeriodPicker legend="Periode dasbor" presets={REPORT_PRESETS} state={state} today={me.today} />
        <FullReportDownload from={period.from} to={period.to} disabled={Boolean(problem)} />
      </div>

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
  );
}
