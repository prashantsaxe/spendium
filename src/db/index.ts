import { drizzle } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';
import * as schema from './schema';

const connectionString = process.env.DATABASE_URL;

if (!connectionString) {
  throw new Error('DATABASE_URL is not set');
}

/**
 * On Vercel every function instance holds its own pool, and the hosted
 * database allows ~50 connections in total, so each pool stays small and
 * lets idle connections go quickly. Override with DATABASE_POOL_MAX.
 */
export const pool = new Pool({
  connectionString,
  max: Number(process.env.DATABASE_POOL_MAX) || (process.env.VERCEL ? 3 : 10),
  idleTimeoutMillis: 10_000,
});
export const db = drizzle({ client: pool, schema });
export type Database = typeof db;
