import type { Kpis } from "@/lib/api";
import { ratio } from "../numbers";

export function netMargin(kpis: Kpis): number | null {
  return ratio(kpis.net_profit, kpis.revenue);
}
