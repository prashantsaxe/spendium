import { relations } from 'drizzle-orm';
import {
  boolean,
  doublePrecision,
  index,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
} from 'drizzle-orm/pg-core';
import type { CategoryType } from '../../lib/categories';
import { user } from './auth';

export type TransactionType = 'debit' | 'credit';
export type RuleDirection = 'any' | 'debit' | 'credit';
export type RuleMode = 'categorize' | 'ask';

export const statements = pgTable(
  'statements',
  {
    id: text('id').primaryKey(),
    userId: text('user_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    uploadedAt: timestamp('uploaded_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
    rawTextExpiresAt: timestamp('raw_text_expires_at', {
      withTimezone: true,
    }).notNull(),
    rawText: text('raw_text'),
    fileHash: text('file_hash'),
  },
  (table) => [
    uniqueIndex('statements_user_id_file_hash_idx').on(table.userId, table.fileHash),
  ],
);

/**
 * Money passed through the user: a credit (Dad sends ₹900) and the debits it
 * covered (₹900 to the pharmacy). Rows in a settlement count as neither
 * spending nor income; any uncovered remainder still counts. See
 * lib/settlements.
 */
export const settlements = pgTable(
  'settlements',
  {
    id: text('id').primaryKey(),
    userId: text('user_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    note: text('note'),
    createdAt: timestamp('created_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [index('settlements_user_id_idx').on(table.userId)],
);

export const transactions = pgTable(
  'transactions',
  {
    id: text('id').primaryKey(),
    statementId: text('statement_id')
      .notNull()
      .references(() => statements.id, { onDelete: 'cascade' }),
    userId: text('user_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    date: text('date').notNull(),
    particulars: text('particulars').notNull(),
    amount: doublePrecision('amount').notNull(),
    type: text('type').$type<TransactionType>().notNull(),
    category: text('category').$type<CategoryType | null>(),
    tags: text('tags').array().notNull().default([]),
    isClarificationNeeded: boolean('is_clarification_needed')
      .notNull()
      .default(false),
    userNotes: text('user_notes'),
    sortOrder: doublePrecision('sort_order'),
    settlementId: text('settlement_id').references(() => settlements.id, {
      onDelete: 'set null',
    }),
    fingerprint: text('fingerprint'),
  },
  (table) => [
    index('transactions_user_id_date_idx').on(table.userId, table.date),
    index('transactions_statement_id_idx').on(table.statementId),
    index('transactions_settlement_id_idx').on(table.settlementId),
    uniqueIndex('transactions_user_id_fingerprint_idx').on(table.userId, table.fingerprint),
  ],
);

export const rules = pgTable(
  'rules',
  {
    id: text('id').primaryKey(),
    userId: text('user_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    vendorPattern: text('vendor_pattern').notNull(),
    category: text('category').$type<CategoryType>().notNull(),
    tags: text('tags').array().notNull().default([]),
    confidence: doublePrecision('confidence').notNull().default(1),
    alternates: text('alternates').array().notNull().default([]),
    /** Which way the money moves for the rule to apply. */
    direction: text('direction').$type<RuleDirection>().notNull().default('any'),
    /** 'ask': suggest the category but always flag the row for the user. */
    mode: text('mode').$type<RuleMode>().notNull().default('categorize'),
    createdAt: timestamp('created_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [index('rules_user_id_idx').on(table.userId)],
);

export const statementsRelations = relations(statements, ({ one, many }) => ({
  user: one(user, { fields: [statements.userId], references: [user.id] }),
  transactions: many(transactions),
}));

export const transactionsRelations = relations(transactions, ({ one }) => ({
  statement: one(statements, {
    fields: [transactions.statementId],
    references: [statements.id],
  }),
  user: one(user, { fields: [transactions.userId], references: [user.id] }),
}));

export type Statement = typeof statements.$inferSelect;
export type NewStatement = typeof statements.$inferInsert;
export type Transaction = typeof transactions.$inferSelect;
export type NewTransaction = typeof transactions.$inferInsert;
export type Rule = typeof rules.$inferSelect;
export type Settlement = typeof settlements.$inferSelect;
export type NewRule = typeof rules.$inferInsert;
