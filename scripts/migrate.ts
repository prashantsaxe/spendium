import { drizzle } from 'drizzle-orm/node-postgres';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import { Pool } from 'pg';

/**
 * Applies pending SQL migrations from ./drizzle. Runs automatically before
 * `dev` and `build`, so a deploy can never ship code that is ahead of the
 * schema. Safe to re-run: already-applied migrations are skipped.
 *
 * Preview deployments are skipped because they usually share the production
 * database and must not apply an unmerged branch's migrations.
 */
async function main() {
  const url = process.env.DATABASE_URL;

  if (!url) {
    console.warn('[migrate] DATABASE_URL is not set, skipping migrations.');
    return;
  }
  if (process.env.VERCEL_ENV === 'preview') {
    console.log('[migrate] Preview deployment, skipping migrations.');
    return;
  }

  const pool = new Pool({ connectionString: url, max: 1 });
  try {
    await migrate(drizzle({ client: pool }), { migrationsFolder: './drizzle' });
    console.log('[migrate] Database is up to date.');
  } finally {
    await pool.end();
  }
}

main().catch((error) => {
  console.error('[migrate] Migration failed:', error);
  process.exit(1);
});
