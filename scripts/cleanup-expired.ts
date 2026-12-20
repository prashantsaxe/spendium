import { pool } from '../src/db';
import { clearExpiredRawText } from '../src/lib/cleanup-expired';

async function main() {
  const cleared = await clearExpiredRawText();
  console.log(`Cleared rawText on ${cleared} expired statement(s).`);
}

main()
  .catch((error) => {
    console.error('Cleanup failed:', error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await pool.end();
  });
