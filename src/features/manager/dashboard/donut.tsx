"use client";

import { useRef, useState } from "react";
import { Cell, Pie, PieChart, Sector, type SectorProps } from "recharts";
import { formatIDR } from "@/lib/format";
import { percent } from "../numbers";
import { SURFACE } from "./palette";

export type Slice = { id: string; name: string; value: number; color: string; share: number };

const SIZE = 232;
const CENTER = SIZE / 2;
const INNER = 78;
const OUTER = 108;
const LIFT = 6;
const TIP_HALF_WIDTH = 104;

type SliceProps = SectorProps & { payload?: Slice };

/** Pointer-only quick look: the list beside it is the way in for keyboards and screen readers, so the ring is hidden from them. */
export default function DonutChart({
  slices,
  activeKey,
  onActive,
  onSelect,
}: {
  slices: Slice[];
  activeKey: string | null;
  onActive: (key: string | null) => void;
  onSelect: (key: string) => void;
}) {
  const box = useRef<HTMLDivElement>(null);
  const [pointer, setPointer] = useState<{ x: number; y: number } | null>(null);
  const active = slices.find((slice) => slice.id === activeKey);

  let anchor = pointer;
  if (active && !anchor) {
    // The list is the one being hovered or focused: put the readout on the middle of that slice's ring.
    const before = slices.slice(0, slices.indexOf(active)).reduce((sum, slice) => sum + slice.share, 0);
    const middle = ((90 - 360 * (before + active.share / 2)) * Math.PI) / 180;
    const radius = (INNER + OUTER) / 2;
    anchor = { x: CENTER + radius * Math.cos(middle), y: CENTER - radius * Math.sin(middle) };
  }

  function track(event: { clientX: number; clientY: number }) {
    const rect = box.current?.getBoundingClientRect();
    if (rect) setPointer({ x: event.clientX - rect.left, y: event.clientY - rect.top });
  }

  return (
    <div ref={box} aria-hidden className="relative" style={{ width: SIZE, height: SIZE }}>
      <PieChart width={SIZE} height={SIZE} accessibilityLayer={false} onMouseLeave={() => { setPointer(null); onActive(null); }}>
        <Pie
          data={slices}
          dataKey="value"
          nameKey="name"
          startAngle={90}
          endAngle={-270}
          innerRadius={INNER}
          outerRadius={OUTER}
          stroke={SURFACE}
          strokeWidth={2}
          isAnimationActive={false}
          rootTabIndex={-1}
          onMouseEnter={(_, index, event) => {
            onActive(slices[index]?.id ?? null);
            track(event);
          }}
          onMouseMove={(_, __, event) => track(event)}
          onMouseLeave={() => {
            setPointer(null);
            onActive(null);
          }}
          onClick={(_, index) => {
            const slice = slices[index];
            if (slice) onSelect(slice.id);
          }}
          shape={(props: SliceProps) => (
            <Sector {...props} outerRadius={(props.outerRadius ?? OUTER) + (props.payload?.id === activeKey ? LIFT : 0)} className="cursor-pointer" />
          )}
        >
          {slices.map((slice) => (
            <Cell key={slice.id} fill={slice.color} />
          ))}
        </Pie>
      </PieChart>
      {active && anchor && (
        <div
          className="pointer-events-none absolute z-10 w-max max-w-[15rem] rounded-control border border-edge bg-surface p-[10px] text-base text-ink shadow-raised"
          style={{ left: Math.min(Math.max(anchor.x, TIP_HALF_WIDTH), SIZE - TIP_HALF_WIDTH), top: anchor.y, transform: "translate(-50%, calc(-100% - 12px))" }}
        >
          <p className="font-bold tabular-nums">{formatIDR(active.value)}</p>
          <p className="[overflow-wrap:anywhere]">
            {active.name} · {percent(active.share)}%
          </p>
        </div>
      )}
    </div>
  );
}
