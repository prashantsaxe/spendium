import { drizzleAdapter } from 'better-auth/adapters/drizzle';
import { betterAuth } from 'better-auth';
import { nextCookies } from 'better-auth/next-js';
import { db } from '../db';

/** This deployment's own URLs on Vercel (preview and branch builds included). */
const vercelOrigins = [process.env.VERCEL_URL, process.env.VERCEL_BRANCH_URL]
  .filter((host): host is string => Boolean(host))
  .map((host) => `https://${host}`);

export const auth = betterAuth({
  database: drizzleAdapter(db, { provider: 'pg' }),
  // BETTER_AUTH_URL in production; a preview deployment falls back to its own URL.
  baseURL: process.env.BETTER_AUTH_URL ?? vercelOrigins[0],
  trustedOrigins: vercelOrigins,
  emailAndPassword: {
    enabled: true,
  },
  plugins: [nextCookies()],
});
