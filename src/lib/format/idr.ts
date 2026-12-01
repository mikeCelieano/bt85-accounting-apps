export const MAX_AMOUNT_DIGITS = 12;
export const MAX_AMOUNT = 999_999_999_999;

function group(digits: string): string {
  return digits.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
}

function toWholeRupiah(n: number | bigint): { negative: boolean; digits: string } {
  if (typeof n === "bigint") {
    const negative = n < BigInt(0);
    return { negative, digits: (negative ? -n : n).toString() };
  }
  if (!Number.isFinite(n)) throw new RangeError("Jumlah uang tidak valid");
  const rounded = Math.round(n);
  const magnitude = Math.abs(rounded);
  // String() would switch to exponent notation from 1e21 on.
  return { negative: rounded < 0, digits: Number.isSafeInteger(magnitude) ? String(magnitude) : BigInt(magnitude).toString() };
}

/** `IDR 15,048,000.00`, negative `-IDR 1,000.00`. */
export function formatIDR(n: number | bigint): string {
  const { negative, digits } = toWholeRupiah(n);
  return `${negative ? "-" : ""}IDR ${group(digits)}.00`;
}

/** Digits with thousands commas for the money field, e.g. `15,048,000`. */
export function formatIDRInput(n: number | bigint): string {
  const { negative, digits } = toWholeRupiah(n);
  return `${negative ? "-" : ""}${group(digits)}`;
}

/**
 * Whole rupiah from typed or pasted text. A trailing `.00` or `,00` is dropped
 * first, otherwise copying "IDR 15,000.00" would read as 1,500,000.
 */
export function parseIDRInput(text: string): number | null {
  const digits = text
    .trim()
    .replace(/[.,]0{1,2}$/, "")
    .replace(/\D/g, "")
    .replace(/^0+(?=\d)/, "");
  if (digits === "") return null;
  if (digits.length > MAX_AMOUNT_DIGITS) return null;
  return Number(digits);
}
