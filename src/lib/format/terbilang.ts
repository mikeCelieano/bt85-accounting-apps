const UNITS = [
  "",
  "satu",
  "dua",
  "tiga",
  "empat",
  "lima",
  "enam",
  "tujuh",
  "delapan",
  "sembilan",
  "sepuluh",
  "sebelas",
];

const SCALES: { value: number; word: string }[] = [
  { value: 1_000_000_000_000, word: "triliun" },
  { value: 1_000_000_000, word: "miliar" },
  { value: 1_000_000, word: "juta" },
  { value: 1_000, word: "ribu" },
];

const MAX_TERBILANG = 999_999_999_999_999;

function underThousand(n: number): string {
  if (n < 12) return UNITS[n];
  if (n < 20) return `${UNITS[n - 10]} belas`;
  if (n < 100) {
    const rest = n % 10;
    return `${UNITS[Math.floor(n / 10)]} puluh${rest ? ` ${UNITS[rest]}` : ""}`;
  }
  const hundreds = Math.floor(n / 100);
  const rest = n % 100;
  const head = hundreds === 1 ? "seratus" : `${UNITS[hundreds]} ratus`;
  return rest ? `${head} ${underThousand(rest)}` : head;
}

/** Amount in everyday Indonesian words, e.g. `1500` -> `seribu lima ratus rupiah`. */
export function terbilang(n: number): string {
  if (!Number.isInteger(n) || Math.abs(n) > MAX_TERBILANG) {
    throw new RangeError("Jumlah uang tidak valid");
  }
  if (n === 0) return "nol rupiah";

  let rest = Math.abs(n);
  const words: string[] = [];
  for (const { value, word } of SCALES) {
    const count = Math.floor(rest / value);
    rest %= value;
    if (count === 0) continue;
    // "seribu" is the only scale that drops "satu"; juta, miliar and triliun keep it.
    words.push(value === 1_000 && count === 1 ? "seribu" : `${underThousand(count)} ${word}`);
  }
  if (rest > 0) words.push(underThousand(rest));

  return `${n < 0 ? "minus " : ""}${words.join(" ")} rupiah`;
}
