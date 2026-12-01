import type { Invoice, InvoicePaymentStatus } from "@/lib/api";
import { terbilang } from "@/lib/format";

export const PAYMENT_STATUS_LABEL: Record<InvoicePaymentStatus, string> = {
  unpaid: "Belum lunas",
  overdue: "Overdue",
  paid: "Lunas",
  void: "Dibatalkan",
};

/** Trailing zeros drop out: `10.00` becomes `10`, `12.50` becomes `12.5`. */
export const formatPercent = (value: number): string => String(Number(value.toFixed(2)));

export const formatQuantity = (value: number): string => String(Number(value.toFixed(2)));

/** The grand total in words, or null when the amount is outside what `terbilang` can say. */
export function amountInWords(amount: number): string | null {
  try {
    return terbilang(amount);
  } catch {
    return null;
  }
}

type DiscountFields = Pick<Invoice, "discount_enabled" | "discount_type" | "discount_percent">;

/** `10%` for a percentage, `Nominal` for a fixed amount. */
export function discountLabel({ discount_type, discount_percent }: DiscountFields): string {
  return discount_type === "percent" && discount_percent !== null ? `${formatPercent(discount_percent)}%` : "Nominal";
}
