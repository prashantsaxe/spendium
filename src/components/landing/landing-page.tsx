import Link from 'next/link';
import {
  BookMarked,
  Check,
  CircleHelp,
  CornerDownRight,
  FileText,
  ShieldCheck,
  Sigma,
} from 'lucide-react';
import { LogoMark, Wordmark } from '@/components/shell/logo';
import {
  CtaButton,
  FaqItem,
  HeroCopy,
  LandingNav,
  RedactionDemo,
} from './client-bits';
import { HeroDemo } from './hero-demo';
import { Reveal } from './motion-bits';
import './landing.css';

/* ──────────────────────────────────────────────────────────────────────────
   Spendium landing page. Same "Ledger at night" system as the app: green-
   black binding, leaf surfaces, paper text, one brass accent that means
   "this needs you". Newsreader carries the voice; Hanken does the work.

   Every product claim on this page is checked against the code:
   - sanitizer: lib/sanitize-for-llm.ts (drops 9+ digit runs, phone handles)
   - model payload: lib/llm-categorize.ts buildLlmPayload (description + type)
   - rules-first matching: lib/match-rules.ts
   ────────────────────────────────────────────────────────────────────────── */

const container = 'mx-auto w-full max-w-[var(--lp-max)] px-[var(--lp-gutter)]';

export function LandingPage({ signedIn }: { signedIn: boolean }) {
  return (
    <div className="landing relative flex-1 overflow-x-clip">
      <LandingNav signedIn={signedIn} />
      <main>
        <Hero signedIn={signedIn} />
        <Principles />
        <HowItWorks />
        <ReviewByVendor />
        <HonestNumbers />
        <Privacy />
        <Faq />
        <ClosingCta signedIn={signedIn} />
      </main>
      <Footer />
    </div>
  );
}

/* ── Hero ─────────────────────────────────────────────────────────────── */

function Hero({ signedIn }: { signedIn: boolean }) {
  return (
    <section className="relative pt-32 sm:pt-40">
      <div aria-hidden className="lp-ruled pointer-events-none absolute inset-x-0 top-0 h-[720px]" />

      <div className={`${container} relative`}>
        <div className="relative max-w-[760px] lg:pl-10">
          {/* The ledger's margin rule. */}
          <div aria-hidden className="lp-margin-rule absolute top-2 bottom-2 left-0 hidden w-px lg:block" />
          <HeroCopy>
            <p className="t-stagger-line t-stagger-line--1 lp-eyebrow mb-6">
              An agentic finance copilot
            </p>
            <h1 className="t-stagger-line t-stagger-line--2 lp-display text-[46px] leading-[1.02] text-balance sm:text-[68px] lg:text-[80px]">
              Correct it once.
              <br />
              <em className="text-muted-foreground">Spendium remembers.</em>
            </h1>
            <p className="t-stagger-line t-stagger-line--3 mt-7 max-w-[54ch] text-[17px] leading-relaxed text-muted-foreground sm:text-[18px]">
              Drop in a bank statement. Spendium strips your account details,
              sorts every transaction, and only asks about the ones it
              can&rsquo;t be sure of. Each answer becomes a rule, so next
              month asks less.
            </p>
            <div className="t-stagger-line t-stagger-line--4 mt-9 flex flex-wrap items-center gap-3">
              <CtaButton href={signedIn ? '/dashboard' : '/sign-up'}>
                {signedIn ? 'Open your dashboard' : 'Upload your first statement'}
              </CtaButton>
              <CtaButton href="#how" variant="ghost">
                See how it learns
              </CtaButton>
            </div>
          </HeroCopy>
        </div>

        <div className="relative mt-16 sm:mt-20">
          <div aria-hidden className="lp-lamp pointer-events-none absolute -inset-x-20 -top-24 bottom-0" />
          <Reveal delay={0.35}>
            <HeroDemo />
          </Reveal>
          <p className="mt-4 text-center text-[12px] text-subtle">
            Illustrative data. Your numbers stay in your account.
          </p>
        </div>
      </div>
    </section>
  );
}

/* ── Principles: three ledger columns ─────────────────────────────────── */

function Principles() {
  const items = [
    {
      icon: BookMarked,
      title: 'Your rules first, AI second',
      body: 'Vendors you’ve already taught it are sorted locally, instantly. Only the unfamiliar ones go to a model.',
    },
    {
      icon: Sigma,
      title: 'Arithmetic in code',
      body: 'Every total is summed from your actual rows. A language model never does the maths.',
    },
    {
      icon: ShieldCheck,
      title: 'Identifiers never leave',
      body: 'The model sees a cleaned description, direction, and amount. Account numbers, dates, and phone/UPI handles are stripped first.',
    },
  ];
  return (
    <section className="mt-28 border-y border-border sm:mt-36">
      <div className={`${container} grid divide-y divide-border md:grid-cols-3 md:divide-x md:divide-y-0`}>
        {items.map((it, i) => (
          <Reveal key={it.title} delay={i * 0.06} className="py-10 md:px-8 md:first:pl-0 md:last:pr-0">
            <it.icon className="size-5 text-subtle" strokeWidth={1.5} />
            <h3 className="mt-5 text-[16px] font-medium">{it.title}</h3>
            <p className="mt-2 text-[15px] leading-relaxed text-muted-foreground">{it.body}</p>
          </Reveal>
        ))}
      </div>
    </section>
  );
}

/* ── Section heading ──────────────────────────────────────────────────── */

function SectionHead({
  index,
  label,
  title,
  children,
}: {
  index: string;
  label: string;
  title: React.ReactNode;
  children?: React.ReactNode;
}) {
  return (
    <Reveal className="max-w-[640px]">
      <p className="lp-eyebrow flex items-center gap-3">
        <span className="tabular-nums text-primary">{index}</span>
        <span className="h-px w-6 bg-border-strong" />
        {label}
      </p>
      <h2 className="lp-display mt-5 text-[36px] leading-[1.08] text-balance sm:text-[48px]">
        {title}
      </h2>
      {children && (
        <p className="mt-5 text-[17px] leading-relaxed text-muted-foreground">{children}</p>
      )}
    </Reveal>
  );
}

/* ── How it works ─────────────────────────────────────────────────────── */

function HowItWorks() {
  return (
    <section id="how" className="scroll-mt-20 py-28 sm:py-36">
      <div className={container}>
        <SectionHead
          index="01"
          label="How it works"
          title="A statement goes in. A ledger you trust comes out."
        />

        <ol className="mt-16 grid grid-cols-[minmax(0,1fr)] gap-px overflow-hidden rounded-[14px] border border-border bg-border md:grid-cols-2">
          <Step n="1" title="Drop in the PDF" body="Text-based statements up to 4 MB. Scanned, corrupt or password-protected files get a plain explanation, not a guess.">
            <div className="flex items-center gap-3 rounded-[10px] border border-dashed border-border-strong px-4 py-4">
              <FileText className="size-5 text-subtle" strokeWidth={1.5} />
              <div className="min-w-0 flex-1">
                <p className="truncate text-[13px]">statement_nov.pdf</p>
                <div className="mt-1.5 h-1 overflow-hidden rounded-full bg-raised">
                  <div className="h-full w-2/3 rounded-full bg-primary" />
                </div>
              </div>
              <span className="text-[12px] text-muted-foreground">Sorting 74 rows</span>
            </div>
          </Step>

          <Step n="2" title="Your details come off" body="Reference numbers, account numbers and phone handles are stripped before anything reaches a model. You still see the full original line.">
            <div className="rounded-[10px] border border-border bg-background/50 px-4 py-4 font-mono text-[12px]">
              <p className="truncate text-foreground">UPIAR/625125487845/DR/Kanishka/SBIN/ 9125923638@ib</p>
              <p className="mt-1.5 truncate text-muted-foreground">
                UPIAR/<span className="mx-0.5 inline-block h-2.5 w-14 translate-y-0.5 rounded-[2px] bg-border-strong" />/DR/Kanishka/SBIN/ <span className="text-primary">phone-handle</span>
              </p>
            </div>
          </Step>

          <Step n="3" title="Sorted, and honest about doubt" body="Your rules run first. What’s left goes to one batched model call, and every guess comes back with a confidence.">
            <ul className="space-y-2 text-[13px]">
              <Tier dot="bg-positive" label="Applied" note="Matched a rule, or certain" />
              <Tier dot="bg-muted-foreground" label="Suggested" note="Likely; one tap to confirm" />
              <Tier dot="bg-primary" label="Needs you" note="No evidence, so it asks" />
            </ul>
          </Step>

          <Step n="4" title="Correct it in plain words" body="Tell the copilot what something is. It fixes every matching row, saves the rule, and the dashboard updates in place.">
            <div className="space-y-2.5 text-[13px]">
              <p className="ml-auto w-fit rounded-[10px] rounded-br-[4px] bg-raised px-3 py-2">
                Modifue is fuel. Always.
              </p>
              <div className="flex items-center gap-2 rounded-[6px] border border-border bg-surface px-3 py-2">
                <BookMarked className="size-3.5 text-primary" />
                <span className="font-mono text-[11.5px]">MODIFUE</span>
                <CornerDownRight className="size-3 text-subtle" />
                Transport
              </div>
            </div>
          </Step>
        </ol>
      </div>
    </section>
  );
}

function Step({
  n,
  title,
  body,
  children,
}: {
  n: string;
  title: string;
  body: string;
  children: React.ReactNode;
}) {
  return (
    <li className="flex min-w-0 flex-col bg-surface p-6 sm:p-9">
      <div className="flex items-baseline gap-3">
        <span className="figure text-[28px] leading-none text-subtle">{n}</span>
        <h3 className="text-[17px] font-medium">{title}</h3>
      </div>
      <p className="mt-3 max-w-[46ch] text-[15px] leading-relaxed text-muted-foreground">{body}</p>
      <div className="mt-auto pt-8">{children}</div>
    </li>
  );
}

function Tier({ dot, label, note }: { dot: string; label: string; note: string }) {
  return (
    <li className="flex items-center gap-3 rounded-[6px] border border-border bg-background/50 px-3 py-2">
      <span className={`size-1.5 rounded-full ${dot}`} />
      <span className="w-24">{label}</span>
      <span className="text-muted-foreground">{note}</span>
    </li>
  );
}

/* ── Review by vendor ─────────────────────────────────────────────────── */

const VENDORS = [
  { name: 'Groww', count: 6, total: '₹18,000', guess: 'Trading & Investments', color: '#6b7fd7', suggested: true },
  { name: 'Modi fuel', count: 5, total: '₹3,000', guess: 'Transport', color: '#4fa3a5', suggested: true },
  { name: 'Kanishka', count: 4, total: '₹2,350', guess: null, color: '#78716c' },
  { name: 'Ravi Tiffin', count: 11, total: '₹1,540', guess: null, color: '#78716c' },
];

function ReviewByVendor() {
  return (
    <section className="border-t border-border bg-surface/40 py-28 sm:py-36">
      <div className={`${container} grid items-center gap-16 lg:grid-cols-[1fr_1.1fr]`}>
        <SectionHead
          index="02"
          label="Review"
          title={
            <>
              Forty-six flags.
              <br />
              <em className="text-muted-foreground">Twenty-five decisions.</em>
            </>
          }
        >
          Uncertain rows are grouped by who you paid, not listed one by one.
          Answer once for a vendor and every matching row is fixed, today and
          in every statement after.
        </SectionHead>

        <Reveal delay={0.1}>
          <div className="lp-window overflow-hidden rounded-[14px] bg-surface">
            <div className="flex items-center justify-between border-b border-border px-5 py-3.5">
              <span className="text-[13px]">Review by vendor</span>
              <span className="flex items-center gap-1.5 rounded-full bg-accent-soft px-2.5 py-1 text-[12px] text-primary">
                <span className="size-1.5 rounded-full bg-primary" />2 need you
              </span>
            </div>
            <ul>
              {VENDORS.map((v) => (
                <li key={v.name} className="flex items-center gap-4 border-b border-border px-5 py-4 last:border-b-0">
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[14px]">{v.name}</p>
                    <p className="text-[12px] text-muted-foreground tabular-nums">
                      {v.count} payments · {v.total}
                    </p>
                  </div>
                  {v.guess ? (
                    <div className="flex items-center gap-2">
                      <span className="hidden items-center gap-1.5 text-[12px] text-muted-foreground sm:flex">
                        <span className="size-1.5 rounded-full" style={{ background: v.color }} />
                        {v.guess}
                      </span>
                      <span className="pressable grid size-8 place-items-center rounded-[6px] border border-border-strong text-foreground">
                        <Check className="size-4" />
                      </span>
                    </div>
                  ) : (
                    <span className="flex items-center gap-1.5 rounded-[6px] border border-primary/40 bg-accent-soft px-2.5 py-1.5 text-[12px] text-primary">
                      <CircleHelp className="size-3.5" />
                      Pick a category
                    </span>
                  )}
                </li>
              ))}
            </ul>
          </div>
        </Reveal>
      </div>
    </section>
  );
}

/* ── The four honest numbers ──────────────────────────────────────────── */

function HonestNumbers() {
  return (
    <section id="numbers" className="scroll-mt-20 border-t border-border py-28 sm:py-36">
      <div className={`${container} grid items-start gap-16 lg:grid-cols-[1fr_1fr]`}>
        <SectionHead
          index="03"
          label="The numbers"
          title="Your debit total is lying to you."
        >
          Most banking apps add up everything that left your account. But
          moving money into investments isn&rsquo;t spending, and paying back
          a friend isn&rsquo;t either. Spendium splits it four ways, so the
          number you&rsquo;re trying to cut is the one you actually see.
        </SectionHead>

        <Reveal delay={0.1}>
          <div className="lp-window rounded-[14px] bg-surface p-6 sm:p-8">
            <div className="flex items-baseline justify-between border-b border-border pb-5">
              <span className="text-[14px] text-muted-foreground">Total debits</span>
              <span className="figure text-[28px] text-subtle line-through decoration-1">₹72,260</span>
            </div>
            <div className="divide-y divide-border">
              <Bucket label="Spent" note="Food, travel, shopping, bills" value="₹35,860" strong />
              <Bucket label="Invested (net)" note="Deposits minus withdrawals" value="₹24,000" />
              <Bucket label="Neutral" note="Self-transfers and loans, kept aside" value="₹12,400" muted />
            </div>
            <div className="mt-2 grid grid-cols-2 gap-px overflow-hidden rounded-[10px] border border-border bg-border">
              <div className="bg-background/60 p-4">
                <p className="text-[12px] text-muted-foreground">Income</p>
                <p className="figure mt-1 text-[22px]">₹65,000</p>
              </div>
              <div className="bg-background/60 p-4">
                <p className="text-[12px] text-muted-foreground">Left over</p>
                <p className="figure mt-1 text-[22px]">₹5,140</p>
              </div>
            </div>
          </div>
        </Reveal>
      </div>
    </section>
  );
}

function Bucket({
  label,
  note,
  value,
  strong,
  muted,
}: {
  label: string;
  note: string;
  value: string;
  strong?: boolean;
  muted?: boolean;
}) {
  return (
    <div className="flex items-baseline justify-between gap-4 py-5">
      <div>
        <p className={muted ? 'text-muted-foreground' : 'text-foreground'}>{label}</p>
        <p className="mt-0.5 text-[13px] text-subtle">{note}</p>
      </div>
      <p
        className={`figure whitespace-nowrap ${strong ? 'text-[40px] leading-none' : 'text-[26px]'} ${muted ? 'text-muted-foreground' : ''}`}
      >
        {value}
      </p>
    </div>
  );
}

/* ── Privacy ──────────────────────────────────────────────────────────── */

function Privacy() {
  const points = [
    ['Only the unfamiliar is sent', 'Rows your rules already know never leave. The more you correct, the less goes out.'],
    ['Description and direction, nothing else', 'No amount, no date, no balance, no account holder. Just a cleaned line and “debit” or “credit”.'],
    ['You keep the original', 'Your table and every chat answer show the real narration from your own records. Only the model gets the cleaned copy.'],
  ];
  return (
    <section id="privacy" className="scroll-mt-20 border-t border-border bg-surface/40 py-28 sm:py-36">
      <div className={container}>
        <SectionHead
          index="04"
          label="Privacy"
          title="The model learns your vendors, not your account."
        />
        <div className="mt-16 grid gap-12 lg:grid-cols-[1.2fr_1fr] lg:gap-20">
          <Reveal>
            <div className="lp-window rounded-[14px] bg-surface p-6 sm:p-8">
              <RedactionDemo />
            </div>
          </Reveal>
          <ul className="space-y-8">
            {points.map(([t, b], i) => (
              <Reveal key={t} delay={0.06 * i}>
                <li className="border-l border-border-strong pl-5">
                  <p className="text-[16px] font-medium">{t}</p>
                  <p className="mt-1.5 text-[15px] leading-relaxed text-muted-foreground">{b}</p>
                </li>
              </Reveal>
            ))}
          </ul>
        </div>
      </div>
    </section>
  );
}

/* ── FAQ ──────────────────────────────────────────────────────────────── */

function Faq() {
  return (
    <section id="faq" className="scroll-mt-20 border-t border-border py-28 sm:py-36">
      <div className={`${container} grid gap-12 lg:grid-cols-[1fr_1.6fr]`}>
        <SectionHead index="05" label="Questions" title="Fair questions." />
        <Reveal className="border-t border-border">
          <FaqItem q="Which statements can I upload?">
            Text-based PDF statements up to 4 MB. If a file is scanned,
            password-protected or damaged, Spendium tells you which, instead of
            returning half a ledger.
          </FaqItem>
          <FaqItem q="Can the AI get my totals wrong?">
            Not the arithmetic. Every total, share and run rate is computed in
            code from your rows. The model only suggests categories, and a
            wrong category is one sentence to fix, permanently.
          </FaqItem>
          <FaqItem q="What happens when it isn’t sure?">
            It says so. Confident guesses are applied, likely ones wait for a
            one-tap confirm, and anything without real evidence is marked
            Unknown and still counted as spending until you decide. Nothing is
            quietly filed as a transfer.
          </FaqItem>
          <FaqItem q="How long does an upload take?">
            Usually under a minute, sometimes a couple when a statement is long.
            You&rsquo;ll see each stage as it happens: reading, cleaning,
            sorting.
          </FaqItem>
          <FaqItem q="Does it get faster over time?">
            Yes. Every correction is saved as a rule that runs locally before
            any model is called, so each month there is less to send and less
            to ask you.
          </FaqItem>
        </Reveal>
      </div>
    </section>
  );
}

/* ── Closing CTA ──────────────────────────────────────────────────────── */

function ClosingCta({ signedIn }: { signedIn: boolean }) {
  return (
    <section className="relative overflow-hidden border-t border-border py-32 sm:py-44">
      <div aria-hidden className="lp-ruled pointer-events-none absolute inset-0" />
      <div className={`${container} relative text-center`}>
        <Reveal>
          <h2 className="lp-display mx-auto max-w-[16ch] text-[42px] leading-[1.05] text-balance sm:text-[64px]">
            Teach it this month.{' '}
            <em className="text-muted-foreground">Skip the work next month.</em>
          </h2>
          <div className="mt-10 flex justify-center">
            <CtaButton href={signedIn ? '/dashboard' : '/sign-up'}>
              {signedIn ? 'Open your dashboard' : 'Upload your first statement'}
            </CtaButton>
          </div>
        </Reveal>
      </div>
    </section>
  );
}

/* ── Footer ───────────────────────────────────────────────────────────── */

function Footer() {
  return (
    <footer className="border-t border-border">
      <div className={`${container} flex flex-col gap-6 py-10 sm:flex-row sm:items-center`}>
        <div className="flex items-center gap-2">
          <LogoMark />
          <Wordmark className="text-[17px]" />
        </div>
        <p className="text-[13px] text-subtle sm:ml-4">
          The finance copilot that learns from every correction.
        </p>
        <div className="flex gap-5 text-[13px] text-muted-foreground sm:ml-auto">
          <Link href="/sign-in" className="transition-colors duration-150 hover:text-foreground">Sign in</Link>
          <Link href="/sign-up" className="transition-colors duration-150 hover:text-foreground">Create account</Link>
          <span className="text-subtle">© 2026</span>
        </div>
      </div>
    </footer>
  );
}
