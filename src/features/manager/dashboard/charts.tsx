"use client";

import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ComposedChart,
  LabelList,
  Line,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { formatIDR } from "@/lib/format";
import { shortIDR } from "../numbers";

const INK = "#111827";
const INK_SOFT = "#374151";
const GRID = "#d5dbe3";
const EDGE = "#6b7689";
const PRIMARY = "#1e40af";
const PRIMARY_SOFT = "#e8eefc";
const MASUK = "#14592b";
const KELUAR = "#8a1c3c";

const TICK = { fontSize: 16, fill: INK_SOFT };

export type TrendPoint = { key: string; label: string; title: string; revenue: number; net_profit: number };

export type WaterfallStep = {
  key: string;
  label: string;
  tone: "total" | "down" | "up";
  range: [number, number];
  value: number;
};

function TooltipBox({ title, lines }: { title: string; lines: { name: string; value: number }[] }) {
  return (
    <div className="rounded-control border border-edge bg-surface p-[10px] text-base text-ink shadow-raised">
      <p className="font-bold">{title}</p>
      {lines.map((line) => (
        <p key={line.name} className="tabular-nums">
          {line.name}: <span className="font-bold">{formatIDR(line.value)}</span>
        </p>
      ))}
    </div>
  );
}

function TrendLegend() {
  return (
    <ul className="mb-2 flex flex-wrap gap-x-5 gap-y-1 text-base text-ink">
      <li className="flex items-center gap-2">
        <span aria-hidden className="inline-block size-4 rounded-[3px] border-2 border-primary bg-primary-soft" />
        Pendapatan (batang)
      </li>
      <li className="flex items-center gap-2">
        <svg aria-hidden width="24" height="12" className="shrink-0">
          <line x1="0" y1="6" x2="24" y2="6" stroke={MASUK} strokeWidth="2.5" />
          <circle cx="12" cy="6" r="4" fill={MASUK} stroke="#ffffff" strokeWidth="2" />
        </svg>
        Laba Bersih (garis)
      </li>
    </ul>
  );
}

export function TrendChart({ points }: { points: TrendPoint[] }) {
  return (
    <div>
      <TrendLegend />
      <div className="h-[300px] w-full" role="img" aria-label="Grafik Pendapatan dan Laba Bersih. Angka lengkap ada di tabel.">
        <ResponsiveContainer width="100%" height="100%">
          <ComposedChart data={points} margin={{ top: 8, right: 8, bottom: 0, left: 0 }} accessibilityLayer={false}>
            <CartesianGrid stroke={GRID} vertical={false} />
            <XAxis dataKey="label" tick={TICK} tickLine={false} axisLine={{ stroke: EDGE }} minTickGap={16} />
            <YAxis tick={TICK} tickLine={false} axisLine={false} width={84} tickFormatter={shortIDR} />
            <ReferenceLine y={0} stroke={EDGE} />
            <Tooltip
              cursor={{ fill: "rgba(30,64,175,0.08)" }}
              content={({ active, payload }) => {
                const point = active ? (payload?.[0]?.payload as TrendPoint | undefined) : undefined;
                if (!point) return null;
                return (
                  <TooltipBox
                    title={point.title}
                    lines={[
                      { name: "Pendapatan", value: point.revenue },
                      { name: "Laba Bersih", value: point.net_profit },
                    ]}
                  />
                );
              }}
            />
            <Bar dataKey="revenue" name="Pendapatan (batang)" fill={PRIMARY_SOFT} stroke={PRIMARY} strokeWidth={2} radius={[4, 4, 0, 0]} maxBarSize={36} />
            <Line
              dataKey="net_profit"
              name="Laba Bersih (garis)"
              type="monotone"
              stroke={MASUK}
              strokeWidth={2.5}
              dot={points.length <= 31 ? { r: 4, fill: MASUK, stroke: "#ffffff", strokeWidth: 2 } : false}
              activeDot={{ r: 6, fill: MASUK, stroke: "#ffffff", strokeWidth: 2 }}
            />
          </ComposedChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}

const WATERFALL_FILL: Record<WaterfallStep["tone"], string> = { total: PRIMARY, down: KELUAR, up: MASUK };

export function WaterfallChart({ steps }: { steps: WaterfallStep[] }) {
  const data = steps.map((step) => ({ ...step, short: shortIDR(step.value) }));
  return (
    <div className="w-full" style={{ height: 64 * steps.length + 40 }} role="img" aria-label="Grafik dari Pendapatan ke Laba Bersih. Angka lengkap ada di tabel.">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} layout="vertical" margin={{ top: 4, right: 72, bottom: 0, left: 0 }} accessibilityLayer={false}>
          <CartesianGrid stroke={GRID} horizontal={false} />
          <XAxis type="number" tick={TICK} tickLine={false} axisLine={{ stroke: EDGE }} tickFormatter={shortIDR} />
          <YAxis type="category" dataKey="label" tick={TICK} tickLine={false} axisLine={false} width={132} interval={0} />
          <ReferenceLine x={0} stroke={EDGE} />
          <Tooltip
            cursor={{ fill: "rgba(30,64,175,0.08)" }}
            content={({ active, payload }) => {
              const step = active ? (payload?.[0]?.payload as WaterfallStep | undefined) : undefined;
              if (!step) return null;
              return <TooltipBox title={step.label} lines={[{ name: step.tone === "down" ? "Dikurangi" : "Jumlah", value: step.value }]} />;
            }}
          />
          <Bar dataKey="range" radius={4} maxBarSize={36}>
            {data.map((step) => (
              <Cell key={step.key} fill={WATERFALL_FILL[step.tone]} />
            ))}
            <LabelList dataKey="short" position="right" fill={INK} fontSize={16} fontWeight={700} />
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
