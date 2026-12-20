import type { Metadata } from 'next';
import { headers } from 'next/headers';
import { LandingPage } from '@/components/landing/landing-page';
import { auth } from '@/lib/auth';

export const metadata: Metadata = {
  title: 'Spendium: correct it once, it remembers',
  description:
    'An agentic finance copilot that learns your spending from every correction. Upload a bank statement; Spendium strips your details, sorts every transaction and asks only about what it can’t be sure of.',
};

/** Public landing page. Signed-in visitors get "Open dashboard" in place of
 * the sign-up CTAs; the session check never blocks the page from rendering. */
export default async function Home() {
  let signedIn = false;
  try {
    const session = await auth.api.getSession({ headers: await headers() });
    signedIn = !!session;
  } catch {
    // Auth/DB unavailable: still show the marketing page.
  }
  return <LandingPage signedIn={signedIn} />;
}
