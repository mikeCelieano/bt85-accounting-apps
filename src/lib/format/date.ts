import { APP_TIMEZONE } from "@/lib/config";

export type DateInput = Date | string;

const ISO_DATE = /^(\d{4})-(\d{2})-(\d{2})$/;

const zoned = new Intl.DateTimeFormat("id-ID", {
  timeZone: APP_TIMEZONE,
  weekday: "long",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

const calendar = new Intl.DateTimeFormat("id-ID", {
  timeZone: "UTC",
  weekday: "long",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

type Parts = {
  weekday: string;
  year: string;
  month: string;
  day: string;
  hour: string;
  minute: string;
};

function read(formatter: Intl.DateTimeFormat, date: Date): Parts {
  const parts = Object.fromEntries(formatter.formatToParts(date).map((p) => [p.type, p.value]));
  return {
    weekday: parts.weekday ?? "",
    year: (parts.year ?? "").padStart(4, "0"),
    month: parts.month ?? "",
    day: parts.day ?? "",
    hour: parts.hour ?? "00",
    minute: parts.minute ?? "00",
  };
}

/** Noon UTC of a calendar day; `Date.UTC` alone would read years 0-99 as 1900-1999. */
function calendarNoon(year: number, month: number, day: number): Date {
  const date = new Date(0);
  date.setUTCFullYear(year, month - 1, day);
  date.setUTCHours(12, 0, 0, 0);
  return date;
}

/** True for a real calendar day written `YYYY-MM-DD`, which is what a date input hands over. */
export function isIsoDate(value: string): boolean {
  const match = ISO_DATE.exec(value);
  if (!match) return false;
  const [year, month, day] = [Number(match[1]), Number(match[2]), Number(match[3])];
  const date = calendarNoon(year, month, day);
  return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
}

// A bare YYYY-MM-DD is a calendar day with no zone: reading it through WIB could shift the day.
function partsOf(input: DateInput): Parts {
  if (typeof input === "string") {
    const match = ISO_DATE.exec(input);
    if (match) {
      if (!isIsoDate(input)) throw new RangeError("Tanggal tidak valid");
      const [, y, m, d] = match;
      return read(calendar, calendarNoon(Number(y), Number(m), Number(d)));
    }
  }
  const date = typeof input === "string" ? new Date(input) : input;
  if (Number.isNaN(date.getTime())) throw new RangeError("Tanggal tidak valid");
  return read(zoned, date);
}

export function formatDate(input: DateInput): string {
  const p = partsOf(input);
  return `${p.day}/${p.month}/${p.year}`;
}

export function formatDateLong(input: DateInput): string {
  const p = partsOf(input);
  return `${p.weekday}, ${p.day}/${p.month}/${p.year}`;
}

/** 24-hour `14:05` in WIB. Id-ID would give `14.05`. */
export function formatTime(input: DateInput): string {
  const p = partsOf(input);
  return `${p.hour}:${p.minute}`;
}

export function formatDateTime(input: DateInput): string {
  const p = partsOf(input);
  return `${p.day}/${p.month}/${p.year} ${p.hour}:${p.minute}`;
}

const NO_VALUE = "–";

function safely(format: (input: DateInput) => string, input: DateInput | null | undefined): string {
  if (input === null || input === undefined || input === "") return NO_VALUE;
  try {
    return format(input);
  } catch {
    return NO_VALUE;
  }
}

/** For text typed or picked by a person: shows "–" instead of throwing when the value is empty or not a date. */
export const formatDateSafe = (input: DateInput | null | undefined): string => safely(formatDate, input);
export const formatDateLongSafe = (input: DateInput | null | undefined): string => safely(formatDateLong, input);
export const formatDateTimeSafe = (input: DateInput | null | undefined): string => safely(formatDateTime, input);
export const formatTimeSafe = (input: DateInput | null | undefined): string => safely(formatTime, input);

/** Plain-Indonesian reason a well-formed date lies outside `min`..`max`, or null when it fits (or is not a date at all). */
export function dateRangeError(value: string, min?: string | null, max?: string | null): string | null {
  if (!isIsoDate(value)) return null;
  const low = min && isIsoDate(min) ? min : null;
  const high = max && isIsoDate(max) ? max : null;
  if (!((low && value < low) || (high && value > high))) return null;
  if (low && high) return low === high ? `Tanggal harus ${formatDate(low)}.` : `Pilih tanggal antara ${formatDate(low)} dan ${formatDate(high)}.`;
  if (low) return `Pilih tanggal ${formatDate(low)} atau sesudahnya.`;
  return `Pilih tanggal ${formatDate(high as string)} atau sebelumnya.`;
}

export type DateParts = { day: number; month: number; year: number };

export type DateFix =
  | { rule: "month" }
  | { rule: "year"; bound: "min" | "max"; year: number }
  | { rule: "day"; typed: string }
  | { rule: "max" }
  | { rule: "min" };

export type DateLimits = { min?: string | null; max?: string | null };

const DEFAULT_MIN_YEAR = 2000;
const DEFAULT_MAX_YEAR = 2100;

const pad = (n: number, width = 2): string => String(n).padStart(width, "0");

const isoOf = ({ day, month, year }: DateParts): string => `${pad(year, 4)}-${pad(month)}-${pad(day)}`;

const daysIn = (year: number, month: number): number => calendarNoon(year, month + 1, 0).getUTCDate();

/** Eight typed digits `ddmmyyyy` as parts; null while the typing is not complete. */
export function partsFromDigits(digits: string): DateParts | null {
  return /^\d{8}$/.test(digits)
    ? { day: Number(digits.slice(0, 2)), month: Number(digits.slice(2, 4)), year: Number(digits.slice(4, 8)) }
    : null;
}

export function partsFromISO(iso: string): DateParts | null {
  return isIsoDate(iso) ? { year: Number(iso.slice(0, 4)), month: Number(iso.slice(5, 7)), day: Number(iso.slice(8, 10)) } : null;
}

/**
 * Turns whatever was typed into a real date inside the limits, so a slip never blocks anyone: month into 1-12, year into
 * the limits' years, day into the month, then the whole date into min..max. `fix` names the last rule that changed it.
 */
export function correctDate(typed: DateParts, limits: DateLimits = {}): { value: string; fix: DateFix | null } {
  const min = limits.min && isIsoDate(limits.min) ? limits.min : null;
  const max = limits.max && isIsoDate(limits.max) ? limits.max : null;
  let { day, month, year } = typed;
  let fix: DateFix | null = null;

  if (month < 1 || month > 12) {
    month = month < 1 ? 1 : 12;
    fix = { rule: "month" };
  }

  const highYear = max ? Number(max.slice(0, 4)) : DEFAULT_MAX_YEAR;
  const lowYear = min ? Number(min.slice(0, 4)) : DEFAULT_MIN_YEAR;
  if (year > highYear) {
    year = highYear;
    fix = { rule: "year", bound: "max", year };
  } else if (year < lowYear) {
    year = lowYear;
    fix = { rule: "year", bound: "min", year };
  }

  const last = daysIn(year, month);
  if (day < 1 || day > last) {
    fix = { rule: "day", typed: `${pad(day)}/${pad(month)}/${pad(year, 4)}` };
    day = Math.min(Math.max(day, 1), last);
  }

  let value = isoOf({ day, month, year });
  if (max && value > max) {
    value = max;
    fix = { rule: "max" };
  } else if (min && value < min) {
    value = min;
    fix = { rule: "min" };
  }
  return { value, fix };
}

/** The weeks of a month, Monday first; `null` fills the days that belong to the neighbouring months. */
export function monthWeeks(year: number, month: number): (number | null)[][] {
  const lead = (calendarNoon(year, month, 1).getUTCDay() + 6) % 7;
  const cells: (number | null)[] = [...Array<null>(lead).fill(null), ...Array.from({ length: daysIn(year, month) }, (_, i) => i + 1)];
  while (cells.length % 7 !== 0) cells.push(null);
  return Array.from({ length: cells.length / 7 }, (_, row) => cells.slice(row * 7, row * 7 + 7));
}

/** The same day number in another month, or that month's last day when it is shorter. */
export function addMonthsKeepDay(iso: string, delta: number): string {
  const parts = partsFromISO(iso);
  if (!parts) throw new RangeError("Tanggal tidak valid");
  const index = parts.year * 12 + (parts.month - 1) + delta;
  const year = Math.floor(index / 12);
  const month = (index % 12) + 1;
  return isoOf({ year, month, day: Math.min(parts.day, daysIn(year, month)) });
}

export type DateFixContext = DateLimits & {
  today?: string;
  /** Why `min` is the lowest date, e.g. "Staf hanya bisa mengisi 7 hari terakhir". */
  minReason?: string;
};

/** One plain sentence saying what was changed and why. */
export function dateFixMessage(fix: DateFix, value: string, context: DateFixContext = {}): string {
  const shown = formatDate(value);
  switch (fix.rule) {
    case "month":
      return `Bulan hanya 1 sampai 12, jadi diisi ${shown}.`;
    case "year":
      return fix.bound === "max" ? `Tahun paling jauh ${fix.year}, jadi diisi ${shown}.` : `Tahun paling awal ${fix.year}, jadi diisi ${shown}.`;
    case "day":
      return `Tanggal ${fix.typed} tidak ada, jadi diisi ${shown}.`;
    case "max":
      return context.today && context.max === context.today ? `Tanggal belum lewat, jadi diisi hari ini (${shown}).` : `Paling lambat ${shown}, jadi diisi ${shown}.`;
    case "min":
      return context.minReason ? `${context.minReason}, jadi diisi ${shown}.` : `Paling awal ${shown}, jadi diisi ${shown}.`;
  }
}

export const formatDateIncomplete = (restored: string): string => `Tanggal belum lengkap, jadi dikembalikan ke ${formatDate(restored)}.`;

/** `dd/mm/yyyy` for a date, or an empty string while there is none. */
export const dateToTyped = (iso: string): string => (isIsoDate(iso) ? formatDate(iso) : "");

/** Keeps only digits and puts the slashes in while someone types: `1`, `12`, `12/1`, `12/11/2026`. */
export function maskTypedDate(text: string): string {
  const digits = text.replace(/\D/g, "").slice(0, 8);
  const day = digits.slice(0, 2);
  const month = digits.slice(2, 4);
  const year = digits.slice(4);
  return [day, month, year].filter((part, index) => part !== "" || index === 0).join("/");
}

export function todayWIB(now: Date = new Date()): string {
  const p = read(zoned, now);
  return `${p.year}-${p.month}-${p.day}`;
}

function parseISO(iso: string): [number, number, number] {
  const match = ISO_DATE.exec(iso);
  if (!match) throw new RangeError("Tanggal tidak valid");
  return [Number(match[1]), Number(match[2]), Number(match[3])];
}

export function addDaysISO(iso: string, days: number): string {
  const [y, m, d] = parseISO(iso);
  const date = calendarNoon(y, m, d + days);
  return `${String(date.getUTCFullYear()).padStart(4, "0")}-${String(date.getUTCMonth() + 1).padStart(2, "0")}-${String(date.getUTCDate()).padStart(2, "0")}`;
}

export function startOfPrevMonthISO(iso: string): string {
  const [y, m] = parseISO(iso);
  const year = m === 1 ? y - 1 : y;
  const month = m === 1 ? 12 : m - 1;
  return `${String(year).padStart(4, "0")}-${String(month).padStart(2, "0")}-01`;
}

export const MONTH_NAMES = [
  "Januari",
  "Februari",
  "Maret",
  "April",
  "Mei",
  "Juni",
  "Juli",
  "Agustus",
  "September",
  "Oktober",
  "November",
  "Desember",
] as const;

const YEAR_MONTH = /^(\d{4})-(\d{2})$/;

function parseMonth(month: string): [number, number] {
  const match = YEAR_MONTH.exec(month);
  const m = match ? Number(match[2]) : 0;
  if (!match || m < 1 || m > 12) throw new RangeError("Bulan tidak valid");
  return [Number(match[1]), m];
}

function toMonth(year: number, month: number): string {
  return `${String(year).padStart(4, "0")}-${String(month).padStart(2, "0")}`;
}

export function monthOf(iso: string): string {
  parseISO(iso);
  return iso.slice(0, 7);
}

/** `November 2026` for `2026-11`. */
export function formatMonthYear(month: string): string {
  const [y, m] = parseMonth(month);
  return `${MONTH_NAMES[m - 1]} ${y}`;
}

/** The day of the month without leading zero (`31`), for tables that already show the month in the title. */
export function formatDayOfMonth(iso: string): string {
  return String(parseISO(iso)[2]);
}

export function addMonths(month: string, delta: number): string {
  const [y, m] = parseMonth(month);
  const index = y * 12 + (m - 1) + delta;
  return toMonth(Math.floor(index / 12), (index % 12) + 1);
}

export function monthBounds(month: string): { from: string; to: string } {
  const [y, m] = parseMonth(month);
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return { from: `${toMonth(y, m)}-01`, to: `${toMonth(y, m)}-${String(last).padStart(2, "0")}` };
}
