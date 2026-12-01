/** PPN rate in percent; the server holds the same value and stores it on each invoice. */
export const INVOICE_TAX_RATE = 11;

type InvoiceCalcItem = { quantity: number | string; unit_price: number };

export type InvoiceCalcInput = {
  items: InvoiceCalcItem[];
  discount_enabled?: boolean;
  discount_type?: "percent" | "amount" | null;
  discount_percent?: number | string | null;
  discount_input?: number | null;
  tax_enabled?: boolean;
  shipping_enabled?: boolean;
  shipping_amount?: number | null;
};

export type InvoiceTotals = {
  line_totals: number[];
  subtotal: number;
  discount_amount: number;
  tax_base: number;
  /** 11 when PPN is on, 0 when off. */
  tax_rate: number;
  tax_amount: number;
  shipping_amount: number;
  grand_total: number;
};

const ZERO = BigInt(0);
const HUNDRED = BigInt(100);
const PERCENT_SCALE = BigInt(10000);

/**
 * Non-negative decimal as an integer scaled by 10^scale, rounded half up like the server's `round(numeric)`.
 * Works on the decimal text so 1.005 rounds to 1.01 instead of following binary floating point.
 */
function scaled(value: number | string | null | undefined, scale: number): bigint {
  let text = typeof value === "number" ? String(value) : String(value ?? "").trim();
  if (typeof value === "number" && /e/i.test(text) && Number.isFinite(value)) text = value.toFixed(20);
  const match = /^(\d+)(?:\.(\d+))?$/.exec(text);
  if (!match) return ZERO;
  const fraction = (match[2] ?? "").padEnd(scale + 1, "0");
  let result = BigInt(match[1] + fraction.slice(0, scale));
  if (fraction.charCodeAt(scale) >= 53) result += BigInt(1);
  return result;
}

function mulDivHalfUp(a: bigint, b: bigint, divisor: bigint): bigint {
  return (a * b + divisor / BigInt(2)) / divisor;
}

/** `round(quantity × unit_price)` to whole rupiah, half up. */
export function computeLineTotal(quantity: number | string, unitPrice: number): number {
  return Number(mulDivHalfUp(scaled(quantity, 2), scaled(unitPrice, 0), HUNDRED));
}

/**
 * Mirrors the server's totals. Invalid or empty values count as 0, and a discount above the subtotal is clamped
 * so a live preview stays readable; the server rejects both.
 */
export function computeInvoiceTotals(input: InvoiceCalcInput): InvoiceTotals {
  const lines = input.items.map((item) => mulDivHalfUp(scaled(item.quantity, 2), scaled(item.unit_price, 0), HUNDRED));
  const subtotal = lines.reduce((sum, line) => sum + line, ZERO);

  let discount = ZERO;
  if (input.discount_enabled) {
    if (input.discount_type === "percent") {
      discount = mulDivHalfUp(subtotal, scaled(input.discount_percent, 2), PERCENT_SCALE);
    } else if (input.discount_type === "amount") {
      discount = scaled(input.discount_input, 0);
    }
    if (discount > subtotal) discount = subtotal;
  }

  const taxBase = subtotal - discount;
  const taxRate = input.tax_enabled ? INVOICE_TAX_RATE : 0;
  const tax = input.tax_enabled ? mulDivHalfUp(taxBase, BigInt(taxRate) * HUNDRED, PERCENT_SCALE) : ZERO;
  const shipping = input.shipping_enabled ? scaled(input.shipping_amount, 0) : ZERO;

  return {
    line_totals: lines.map(Number),
    subtotal: Number(subtotal),
    discount_amount: Number(discount),
    tax_base: Number(taxBase),
    tax_rate: taxRate,
    tax_amount: Number(tax),
    shipping_amount: Number(shipping),
    grand_total: Number(taxBase + tax + shipping),
  };
}
