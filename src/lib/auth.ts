import { drizzleAdapter } from 'better-auth/adapters/drizzle';
import { betterAuth } from 'better-auth';
import { nextCookies } from 'better-auth/next-js';
import { db } from '../db';

/** This deployment's own URLs on Vercel (production alias, preview, and branch builds). */
const vercelOrigins = [
  process.env.VERCEL_PROJECT_PRODUCTION_URL,
  process.env.VERCEL_URL,
  process.env.VERCEL_BRANCH_URL,
]
  .filter((host): host is string => Boolean(host))
  .map((host) => `https://${host}`);

export const auth = betterAuth({
  database: drizzleAdapter(db, { provider: 'pg' }),
  // BETTER_AUTH_URL in production; falls back to the Vercel production/deployment URL.
  baseURL: process.env.BETTER_AUTH_URL ?? vercelOrigins[0],
  trustedOrigins: vercelOrigins,
  emailAndPassword: {
    enabled: true,
  },
  plugins: [nextCookies()],
});
