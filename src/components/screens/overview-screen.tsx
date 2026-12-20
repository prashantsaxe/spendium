'use client';

import { CategoryRanking } from '@/components/overview/category-ranking';
import { BiggestPayments } from '@/components/overview/biggest-payments';
import { Habits } from '@/components/overview/habits';
import { KpiRow } from '@/components/overview/kpi-row';
import { ReviewBanner } from '@/components/overview/review-banner';
import { SpendPace } from '@/components/overview/spend-pace';
import { SpendShape } from '@/components/overview/spend-shape';
import { UploadFlow } from '@/components/upload/upload-flow';
import { useAppStore } from '@/store/use-app-store';
import { ScreenSkeleton } from './screen-states';

/**
 * Overview reads top to bottom as "am I okay → where → what repeats → what
 * was big": the four totals, the spending pace against last period next to
 * the cuttable split, categories next to the habits that leak money, then
 * the biggest single payments. Every number comes from lib/dashboard.
 */
export function OverviewScreen() {
  const hydrated = useAppStore((s) => s.hydrated);
  const count = useAppStore((s) => s.transactions.length);

  if (!hydrated) return <ScreenSkeleton />;
  if (count === 0) return <EmptyOverview />;

  return (
    <>
      <ReviewBanner />
      <KpiRow />
      <div className="grid gap-4 lg:gap-5 xl:grid-cols-3">
        <SpendPace className="xl:col-span-2" />
        <SpendShape />
      </div>
      <div className="mt-4 grid gap-4 lg:mt-5 lg:gap-5 xl:grid-cols-3">
        <CategoryRanking className="xl:col-span-2" />
        <Habits />
      </div>
      <BiggestPayments />
    </>
  );
}

function EmptyOverview() {
  return (
    <section className="mx-auto max-w-xl pt-6 lg:pt-14">
      <h2 className="page-title text-[30px] leading-[1.15] text-balance lg:text-[38px]">
        Start with one bank statement.
      </h2>
      <p className="mt-3 max-w-md text-[15px] text-muted-foreground">
        Spendium reads the PDF, removes your personal details, and sorts every
        transaction. Anything it isn&rsquo;t sure about comes to you, and each
        answer becomes a rule for next time.
      </p>
      <div className="mt-8">
        <UploadFlow />
      </div>
    </section>
  );
}
