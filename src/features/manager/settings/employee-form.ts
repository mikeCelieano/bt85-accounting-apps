import type { ComboOption } from "@/components/ui";
import type { AdminCategory, AdminEmployee } from "@/lib/api";
import { formatDate } from "@/lib/format";

export const NO_SALES = "none";

export type SalesName = { id: string; name: string; takenBy: string | null };

const RATE_FORMAT = new Intl.NumberFormat("id-ID", { maximumFractionDigits: 2 });
const RATE_TEXT = /^(\d{0,3})(?:[.,](\d{0,2}))?$/;

export const formatRate = (value: number): string => RATE_FORMAT.format(value);

export type RateInput = { ok: true; value: number | null } | { ok: false };

/** Empty text is "no rate typed", not an error: linking a name without a rate yet is allowed. */
export function parseRate(text: string): RateInput {
  const typed = text.trim().replace(/\s*%$/, "");
  if (typed === "") return { ok: true, value: null };
  const match = RATE_TEXT.exec(typed);
  if (!match || (match[1] === "" && !match[2])) return { ok: false };
  const value = Number(`${match[1] || "0"}.${match[2] || "0"}`);
  return value <= 100 ? { ok: true, value } : { ok: false };
}

/** The employee's own link stays listed even after its name was archived, so the form still shows it. Lainnya is a default, not a person. */
export function salesNames(categories: AdminCategory[] | undefined, employee: AdminEmployee | null, employees: AdminEmployee[]): SalesName[] {
  const holder = new Map(employees.flatMap((other) => (other.sales_subcategory_id && other.id !== employee?.id ? [[other.sales_subcategory_id, other.name] as const] : [])));
  const own = employee?.sales_subcategory_id ?? null;
  const listed = (categories?.find((category) => category.code === "SALES_TO")?.subcategories ?? [])
    .filter((sub) => sub.id === own || (sub.is_active && sub.code !== "OTHERS"))
    .map((sub) => ({ id: sub.id, name: sub.name, takenBy: holder.get(sub.id) ?? null }));
  if (own && employee?.sales_name && !listed.some((item) => item.id === own)) listed.unshift({ id: own, name: employee.sales_name, takenBy: null });
  return listed;
}

export function salesOptions(names: SalesName[]): ComboOption[] {
  return [
    { value: NO_SALES, label: "Tidak ada" },
    ...names.map((item) => (item.takenBy ? { value: item.id, label: `${item.name} (dipakai ${item.takenBy})`, disabled: true } : { value: item.id, label: item.name })),
  ];
}

export function matchSalesName(typed: string, names: SalesName[]): string | null {
  const wanted = typed.trim().toLocaleLowerCase("id");
  if (wanted === "") return null;
  return names.find((item) => !item.takenBy && item.name.trim().toLocaleLowerCase("id") === wanted)?.id ?? null;
}

export function rateSince(employee: AdminEmployee | null): string | null {
  if (!employee || employee.incentive_rate === null) return null;
  if (employee.rate_since === null) return "Berlaku sejak awal";
  const before = employee.previous_rate === null ? "" : ` (sebelumnya ${formatRate(employee.previous_rate)}%)`;
  return `Berlaku sejak ${formatDate(employee.rate_since)}${before}`;
}

/** A stored rate means nothing without a linked name, so it is left out then. */
export function salesSummary(employee: AdminEmployee): string[] {
  if (!employee.sales_name) return [];
  return [`Sales TO: ${employee.sales_name}`, ...(employee.incentive_rate === null ? [] : [`Insentif ${formatRate(employee.incentive_rate)}%`])];
}
