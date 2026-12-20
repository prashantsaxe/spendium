/**
 * Readers for the values found in a statement table: dates, money amounts,
 * debit/credit markers. Pure and layout-agnostic, so every bank's quirks
 * (dd/mm/yy, "05 Sep 2026", "1,23,456.00 Cr", "(500.00)") land here once.
 */

const MONTHS: Record<string, number> = {
  jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6,
  jul: 7, aug: 8, sep: 9, sept: 9, oct: 10, nov: 11, dec: 12,
};

function monthFromName(name: string): number | null {
  const key = name.toLowerCase();
  if (key in MONTHS) return MONTHS[key];
  const short = key.slice(0, 3);
  return short in MONTHS ? MONTHS[short] : null;
}

function iso(day: number, month: number, year: number): string | null {
  if (year < 100) year += 2000;
  if (month < 1 || month > 12 || day < 1 || day > 31 || year < 1990 || year > 2100) return null;
  const d = new Date(Date.UTC(year, month - 1, day));
  if (d.getUTCMonth() !== month - 1) return null; // 31-02 and friends
  return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

/**
 * Read a date at the start of a cell; anything after it (a time, a second
 * date) is ignored. Day-first, as Indian statements are. Returns ISO
 * yyyy-mm-dd, or null when the cell doesn't start with a date.
 */
export function parseDate(text: string): string | null {
  const s = text.trim();
  if (!s) return null;
  let m = s.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4}|\d{2})(?!\d)/);
  if (m) return iso(Number(m[1]), Number(m[2]), Number(m[3]));
  m = s.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})(?!\d)/);
  if (m) return iso(Number(m[3]), Number(m[2]), Number(m[1]));
  m = s.match(/^(\d{1,2})[-/.\s]+([A-Za-z]{3,9})[-/.,\s]+(\d{4}|\d{2})(?!\d)/);
  if (m) {
    const month = monthFromName(m[2]);
    return month ? iso(Number(m[1]), month, Number(m[3])) : null;
  }
  m = s.match(/^([A-Za-z]{3,9})\s+(\d{1,2}),?\s+(\d{4})(?!\d)/);
  if (m) {
    const month = monthFromName(m[1]);
    return month ? iso(Number(m[2]), month, Number(m[3])) : null;
  }
  return null;
}

export interface ParsedAmount {
  /** Always positive. */
  value: number;
  /** -1 when written negative ("-500", "(500)", "500-"), else 1. */
  sign: 1 | -1;
  /** An explicit Cr/Dr written with the number. */
  marker: 'cr' | 'dr' | null;
}

const AMOUNT_RE = /^(\(?)(-?)\s*([\d,]*\d(?:\.\d{1,2})?)\s*(-?)(\)?)$/;

/**
 * Read a money cell: "1,23,456.78", "500", "28,428.27 Cr", "Dr 45.00",
 * "-12.00", "(12.00)", "₹ 99.00". Returns null for anything else, including
 * dates and words, so a stray token never becomes money.
 */
export function parseAmount(text: string): ParsedAmount | null {
  let s = text.trim();
  if (!s) return null;
  s = s.replace(/₹|\bINR\b|\bRs\.?/gi, '').trim();

  let marker: ParsedAmount['marker'] = null;
  // "500.00 Cr", "500.00Dr.", "500.00(Dr)", "500.00 [CR]"
  const suffix = s.match(/\s*[([]?\s*(cr|dr)\.?\s*[)\]]?$/i);
  if (suffix) {
    marker = suffix[1].toLowerCase() as 'cr' | 'dr';
    s = s.slice(0, suffix.index).trim();
  } else {
    const prefix = s.match(/^[([]?\s*(cr|dr)\.?\s*[)\]]?\s*(?=[\d(-])/i);
    if (prefix) {
      marker = prefix[1].toLowerCase() as 'cr' | 'dr';
      s = s.slice(prefix[0].length).trim();
    }
  }

  const m = s.match(AMOUNT_RE);
  if (!m) return null;
  const [, open, minus, digits, trailingMinus, close] = m;
  if ((open === '(') !== (close === ')')) return null;
  // Commas only as digit grouping, Western (1,234,567) or Indian (12,34,567).
  if (
    digits.includes(',') &&
    !/^\d{1,3}(?:,\d{3})*(?:\.\d{1,2})?$/.test(digits) &&
    !/^\d{1,2}(?:,\d{2})*,\d{3}(?:\.\d{1,2})?$/.test(digits)
  ) {
    return null;
  }
  const value = Number(digits.replace(/,/g, ''));
  if (!Number.isFinite(value)) return null;
  const negative = open === '(' || minus === '-' || trailingMinus === '-';
  return { value: round2(value), sign: negative ? -1 : 1, marker };
}

/** A balance as a signed number: Dr / negative means overdrawn. */
export function signedBalance(a: ParsedAmount): number {
  return a.marker === 'dr' || a.sign === -1 ? -a.value : a.value;
}

/** A Dr/Cr column's word, if it is one. */
export function parseMarker(text: string): 'cr' | 'dr' | null {
  const s = text.trim().toLowerCase().replace(/\.$/, '');
  if (s === 'cr' || s === 'c' || s === 'credit') return 'cr';
  if (s === 'dr' || s === 'd' || s === 'debit') return 'dr';
  return null;
}

export function round2(n: number): number {
  return Math.round((n + Number.EPSILON) * 100) / 100;
}

/**
 * Mask identifiers in text that is kept or shown: account and card numbers
 * (any run of 9+ digits keeps only its last 4), IFSC codes and email
 * addresses. A second net behind the header cut; amounts and dates are never
 * 9 straight digits, so they're untouched.
 */
export function maskIdentifiers(text: string): string {
  return text
    .replace(/[\w.+-]+@[\w-]+\.[a-z]{2,}(?:\.[a-z]{2,})?/gi, '[email]')
    .replace(/\b[A-Z]{4}0[A-Z0-9]{6}\b/g, '[ifsc]')
    .replace(/\d{9,}/g, (run) => `${'x'.repeat(run.length - 4)}${run.slice(-4)}`);
}
