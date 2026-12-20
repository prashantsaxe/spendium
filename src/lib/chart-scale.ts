/**
 * Axis helpers for charts: display scale only, never money math.
 * `niceTicks` picks 1/2/2.5/5 × 10ⁿ steps so labels read like a human
 * wrote them (0, 500, 1k, 1.5k, 2k), not 0, 450, 900, 1k.
 */
export function niceTicks(max: number, target = 4): number[] {
  if (!(max > 0)) return [0];
  const rough = max / target;
  const power = 10 ** Math.floor(Math.log10(rough));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * power).find((s) => s >= rough)!;
  const ticks: number[] = [];
  for (let t = 0; t < max + step; t += step) ticks.push(Number(t.toFixed(6)));
  return ticks;
}

/** ₹ axis label: 0, 500, 1k, 1.5k, 12k, 1.2L (Indian lakh above 1,00,000). */
export function compactInr(value: number): string {
  const abs = Math.abs(value);
  const trim = (n: number) => String(Number(n.toFixed(1)));
  if (abs >= 100000) return `₹${trim(value / 100000)}L`;
  if (abs >= 1000) return `₹${trim(value / 1000)}k`;
  return `₹${Math.round(value)}`;
}
