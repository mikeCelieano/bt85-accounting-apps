export const SLOT_COLORS = ["#2f6fd0", "#c25a16", "#0e8a74", "#9a7400", "#c2457a"] as const;
export const REST_COLOR = "#6b7689";

export const INK = "#111827";
export const INK_SOFT = "#374151";
export const GRID = "#d5dbe3";
export const EDGE = "#6b7689";
export const SURFACE = "#ffffff";
export const PRIMARY = "#1e40af";
export const PRIMARY_SOFT = "#e8eefc";
export const MASUK = "#14592b";
export const KELUAR = "#8a1c3c";

export const TICK = { fontSize: 16, fill: INK_SOFT };

export const slotColor = (slot: number | null): string => (slot === null ? REST_COLOR : SLOT_COLORS[slot]);
