const PHONE_HANDLE_LABEL = 'phone-handle';
const QR_HANDLE_LABEL = 'qr-handle';

function letterCount(s: string): number {
  let n = 0;
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    if ((c >= 65 && c <= 90) || (c >= 97 && c <= 122)) n++;
  }
  return n;
}

/**
 * Local part of a UPI handle/email before `@`. Never returns `@` or bank suffix.
 */
function processHandleLocal(local: string): string {
  const normalized = local.trim();
  if (normalized.length === 0) return QR_HANDLE_LABEL;

  const digitsOnly = normalized.replace(/\D/g, '');
  if (/^\d{10,}/.test(normalized) || digitsOnly.length >= 10) {
    return PHONE_HANDLE_LABEL;
  }

  const strippedDigits = normalized.replace(/\d{6,}/g, '');
  const cleaned = strippedDigits.replace(/\s+/g, '').trim();
  if (letterCount(cleaned) < 3) {
    return QR_HANDLE_LABEL;
  }
  return cleaned;
}

export function sanitizeForLlm(input: { particulars: string }): string {
  const kept: string[] = [];
  for (const rawToken of input.particulars.split(/\s+/)) {
    if (!rawToken.includes('@')) {
      kept.push(rawToken);
      continue;
    }
    if (rawToken.includes('/')) {
      const segments = rawToken.split('/');
      const out: string[] = [];
      for (const seg of segments) {
        if (!seg.includes('@')) {
          out.push(seg);
          continue;
        }
        const atIdx = seg.indexOf('@');
        const local = seg.slice(0, atIdx);
        out.push(processHandleLocal(local));
      }
      const joined = out.join('/');
      if (joined !== '') kept.push(joined);
    } else {
      const atIdx = rawToken.indexOf('@');
      const local = rawToken.slice(0, atIdx);
      kept.push(processHandleLocal(local));
    }
  }
  return kept
    .join(' ')
    .replace(/\d{9,}/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}
