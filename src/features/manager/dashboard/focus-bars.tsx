"use client";

import { Bar, BarChart, CartesianGrid, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { shortIDR } from "../numbers";
import { EDGE, GRID, PRIMARY, TICK } from "./palette";
import { TooltipBox } from "./tooltip";
import type { FocusPoint } from "./trend";

export default function FocusBars({ points, label }: { points: FocusPoint[]; label: string }) {
  return (
    <div className="h-[240px] w-full" role="group" aria-label={`${label}. Angka lengkap ada di tabel.`}>
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={points} margin={{ top: 8, right: 8, bottom: 0, left: 0 }}>
          <CartesianGrid stroke={GRID} vertical={false} />
          <XAxis dataKey="label" tick={TICK} tickLine={false} axisLine={{ stroke: EDGE }} minTickGap={16} />
          <YAxis tick={TICK} tickLine={false} axisLine={false} width={84} tickFormatter={shortIDR} />
          <ReferenceLine y={0} stroke={EDGE} />
          <Tooltip
            cursor={{ fill: "rgba(30,64,175,0.08)" }}
            content={({ active, payload }) => {
              const point = active ? (payload?.[0]?.payload as FocusPoint | undefined) : undefined;
              if (!point) return null;
              return <TooltipBox title={point.title} lines={[{ name: "Nominal", value: point.amount }]} />;
            }}
          />
          <Bar dataKey="amount" name="Nominal" fill={PRIMARY} radius={[4, 4, 0, 0]} maxBarSize={24} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
