import { z } from 'zod';
import { CATEGORIES, type CategoryType } from './categories';
import { normalizeMatchKey } from './parse-statement';

/**
 * POST /api/rules payload: "this vendor is always this category", sent from
 * the Review screen. Pure (no I/O), so it's unit-tested directly; the route
 * authenticates, parses with this, then runs the same `planRuleChange` the
 * chat agent's create_rule tool uses, so a rule saved here behaves exactly
 * like one saved through the copilot.
 */

/** Shorter patterns match too much: a 2-letter rule would catch half the
 * statement. The chat tool has no such floor; the UI sends display vendors,
 * so it can afford one. */
export const MIN_PATTERN_LENGTH = 3;

const ANSWERABLE = CATEGORIES.filter((c) => c !== 'Unknown') as [CategoryType, ...CategoryType[]];

const directionSchema = z.enum(['any', 'debit', 'credit']);
const modeSchema = z.enum(['categorize', 'ask']);
export type RuleDirection = z.infer<typeof directionSchema>;
export type RuleMode = z.infer<typeof modeSchema>;

const ruleSchema = z
  .object({
    vendorPattern: z.string().trim().min(1).max(80),
    category: z.enum(ANSWERABLE),
    direction: directionSchema.optional(),
    mode: modeSchema.optional(),
  })
  .strict();

export type ParsedRuleRequest =
  | {
      ok: true;
      vendorPattern: string;
      category: CategoryType;
      direction: RuleDirection;
      mode: RuleMode;
    }
  | { ok: false; error: string };

export function parseRuleRequest(body: unknown): ParsedRuleRequest {
  const parsed = ruleSchema.safeParse(body);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? 'Invalid rule.' };
  }
  const vendorPattern = normalizeMatchKey(parsed.data.vendorPattern);
  if (vendorPattern.length < MIN_PATTERN_LENGTH) {
    return {
      ok: false,
      error: `A vendor needs at least ${MIN_PATTERN_LENGTH} letters or digits to make a rule.`,
    };
  }
  return {
    ok: true,
    vendorPattern,
    category: parsed.data.category,
    direction: parsed.data.direction ?? 'any',
    mode: parsed.data.mode ?? 'categorize',
  };
}

/** Rows a rule pattern applies to: the matcher's own test (normalised bank
 * text contains the normalised pattern, and the money moves the rule's way). */
export function rowsMatchingPattern<T extends { particulars: string; type?: string }>(
  rows: readonly T[],
  vendorPattern: string,
  direction: RuleDirection = 'any',
): T[] {
  return rows.filter(
    (row) =>
      normalizeMatchKey(row.particulars).includes(vendorPattern) &&
      (direction === 'any' || row.type === direction),
  );
}

const updateSchema = z
  .object({
    category: z.enum(ANSWERABLE).optional(),
    direction: directionSchema.optional(),
    mode: modeSchema.optional(),
  })
  .strict()
  .refine((u) => u.category || u.direction || u.mode, 'Nothing to update.');

export type RuleUpdate = { category?: CategoryType; direction?: RuleDirection; mode?: RuleMode };

/** PATCH /api/rules/[id] payload: any of the rule's category, direction, mode. */
export function parseRuleUpdate(
  body: unknown,
): ({ ok: true } & RuleUpdate) | { ok: false; error: string } {
  const parsed = updateSchema.safeParse(body);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? 'Invalid update.' };
  }
  const { category, direction, mode } = parsed.data;
  return {
    ok: true,
    ...(category && { category }),
    ...(direction && { direction }),
    ...(mode && { mode }),
  };
}
