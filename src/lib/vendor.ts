/**
 * Vendor names from raw bank narrations. Display names are NEVER stored and
 * never sent anywhere: the raw `particulars` stay the source of truth and
 * are always one click away in the UI. The untidied name doubles as the
 * parser's in-memory counterparty.
 *
 *   UPIAR/626…/DR/Kanishka/SBIN/ 912…@ib     → Kanishka
 *   UPIAB/104…/CR/GROWW IN/HDFC/groww.bal…   → Groww In
 *   NEFT:GR0WW INVEST TECH PVTLTD - DSCN…    → Gr0ww Invest Tech Pvtltd
 *   IMPSAB/123…/GrowwInvest Tech P/456…      → GrowwInvest Tech P
 *   POS:FLIPKARTPAYMEN/GURGAON/123…          → Flipkartpaymen
 *   UPI/RAVI KUMAR/UBIN/4786…/Payment from   → Ravi Kumar
 *   Recd:IMPS/6305…/PRIYA S/KKBK/…           → Priya S
 *   PCI/6318/EXAMPLESHOP.COM/…               → Exampleshop
 *   NACH-MUT-DR-ACME INVEST TECH PR-9EHQ…    → Acme Invest Tech
 *   Sms Charges For Sept Qtr ,2026           → (unchanged)
 */
const UPI = /^UPI[A-Z]{0,3}\/(.*)$/i;
const NEFT_IMPS_RTGS = /^(?:NEFT|RTGS|IMPS)[A-Z]*[:/-]\s*([^-/]+)/i;
const IMPS_SLASH = /^IMPS[A-Z]*\/\d+\/([^/]+)/i;
/** Card spends: POS:SHOP/… or PCI/6318/SHOP.COM/… (channel, optional card digits, merchant). */
const CARD = /^(?:POS|PCI|PCD)[:/]\s*(?:\d{4}\/)?([^/]+)/i;
/** Mandates: NACH-MUT-DR-ACME INVEST TECH PR-9EHQ49KJ5OFQIB → the payee before the mandate ref. */
const MANDATE = /^(?:NACH|ACH|ECS)(?:[-/:][A-Z]{2,4})*?[-/:](?:DR|CR)[-/:]([^/]+)/i;
/** "Recd:" / "Sent:" style prefixes some banks put before the channel. */
const DIRECTION_PREFIX = /^[A-Za-z]{2,5}:\s*(?=(?:UPI|IMPS|NEFT|RTGS)\b)/i;

/**
 * UPI narrations put the name in different places: UPIAR/ref/DR/name/…,
 * UPI/DR/ref/name/…, UPI/name/bank/ref/…. With a DR/CR marker the name
 * follows it (past a long reference number); without one, it follows any
 * leading reference numbers.
 */
function upiName(rest: string): string | undefined {
  const segments = rest.split('/').map((s) => s.trim());
  const marker = segments.slice(0, 3).findIndex((s) => /^(?:DR|CR)$/i.test(s));
  let i = marker + 1;
  if (marker >= 0) {
    if (/^\d{6,}$/.test(segments[i] ?? '')) i++;
  } else {
    while (i < segments.length && /^\d+$/.test(segments[i])) i++;
  }
  return segments[i];
}

/** Drops a trailing mandate / reference token (long, with digits) from a payee. */
function withoutTrailingRef(name: string): string {
  return name.replace(/\s+\S*\d\S*$/, (tail) => (tail.trim().length >= 8 ? '' : tail));
}

function tidy(name: string): string {
  let out = name.replace(/\s+/g, ' ').trim();
  out = out.replace(/^www\.?/i, '').replace(/\.(?:com|in|co\.in|net|org)$/i, '');
  // Re-case only when the bank shouted or whispered; keep mixed case as is.
  if (out === out.toUpperCase() || out === out.toLowerCase()) {
    out = out
      .toLowerCase()
      .replace(/(^|[\s&.(])([a-z])/g, (_, pre: string, ch: string) => pre + ch.toUpperCase());
  } else {
    // Mixed, like "Mr RAMESH RATH": re-case only the shouted words.
    out = out.replace(/\b[A-Z]{3,}\b/g, (w) => w[0] + w.slice(1).toLowerCase());
  }
  return out;
}

/**
 * The payee or payer as the bank printed it (not re-cased), or null when the
 * narration has no recognisable name. The parser keeps this as a row's
 * counterparty; prettyVendor tidies it for display.
 */
export function vendorName(particulars: string): string | null {
  const text = particulars.trim().replace(DIRECTION_PREFIX, '');
  const upi = text.match(UPI);
  const mandate = text.match(MANDATE);
  const name = upi
    ? upiName(upi[1])
    : mandate
      ? withoutTrailingRef(mandate[1].trim())
      : (text.match(IMPS_SLASH) ?? text.match(NEFT_IMPS_RTGS) ?? text.match(CARD))?.[1]?.trim();
  return name && /[a-z]/i.test(name) ? name.trim() : null;
}

export function prettyVendor(particulars: string): string {
  const name = vendorName(particulars);
  return name ? tidy(name) : particulars.trim();
}
