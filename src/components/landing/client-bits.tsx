'use client';

import { motion } from 'framer-motion';
import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { cn } from 'cn';
import { LogoMark, Wordmark } from '@/components/shell/logo';
import { EASE } from '@/lib/motion';

/* ── Nav ─────────────────────────────────────────────────────────────────
   Transparent over the hero; gains a surface and hairline once the page
   scrolls, so it never sits as a heavy bar over the product shot. */
export function LandingNav({ signedIn }: { signedIn: boolean }) {
  const [scrolled, setScrolled] = useState(false);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 8);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  return (
    <header
      className={cn(
        'fixed inset-x-0 top-0 z-50 border-b transition-[background-color,border-color] duration-250 ease-smooth',
        scrolled
          ? 'border-border bg-background/80 backdrop-blur-md'
          : 'border-transparent bg-transparent',
      )}
    >
      <nav className="mx-auto flex h-16 max-w-[var(--lp-max)] items-center gap-8 px-[var(--lp-gutter)]">
        <Link href="/" className="flex items-center gap-2" aria-label="Spendium home">
          <LogoMark />
          <Wordmark />
        </Link>
        <div className="hidden items-center gap-6 text-[14px] text-muted-foreground md:flex">
          <a href="#how" className="transition-colors duration-150 hover:text-foreground">How it works</a>
          <a href="#numbers" className="transition-colors duration-150 hover:text-foreground">The numbers</a>
          <a href="#privacy" className="transition-colors duration-150 hover:text-foreground">Privacy</a>
          <a href="#faq" className="transition-colors duration-150 hover:text-foreground">FAQ</a>
        </div>
        <div className="ml-auto flex items-center gap-2">
          {signedIn ? (
            <CtaButton href="/dashboard" size="sm">Open dashboard</CtaButton>
          ) : (
            <>
              <Link
                href="/sign-in"
                className="pressable hidden h-8 items-center rounded-[6px] px-3 text-[14px] text-muted-foreground transition-colors duration-150 hover:text-foreground sm:inline-flex"
              >
                Sign in
              </Link>
              <CtaButton href="/sign-up" size="sm">Get started</CtaButton>
            </>
          )}
        </div>
      </nav>
    </header>
  );
}

/* ── CTA button with the transitions.dev "learn more" chevron ─────────── */
export function Chevron() {
  return (
    <span className="t-learn-chevron" aria-hidden>
      <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" className="size-4">
        <path className="t-learn-arm t-learn-arm-top" d="M6 4L10 8" />
        <path className="t-learn-arm t-learn-arm-bot" d="M10 8L6 12" />
      </svg>
    </span>
  );
}

export function CtaButton({
  href,
  children,
  variant = 'primary',
  size = 'lg',
}: {
  href: string;
  children: React.ReactNode;
  variant?: 'primary' | 'ghost';
  size?: 'sm' | 'lg';
}) {
  return (
    <Link
      href={href}
      className={cn(
        't-learn pressable inline-flex items-center gap-1.5 rounded-[6px] font-medium whitespace-nowrap transition-colors duration-150',
        size === 'lg' ? 'h-11 pr-3.5 pl-5 text-[15px]' : 'h-8 pr-2 pl-3 text-[14px]',
        variant === 'primary'
          ? 'bg-primary text-primary-foreground hover:bg-[color-mix(in_oklab,var(--brass)_88%,white)]'
          : 'border border-border-strong text-foreground hover:bg-raised',
      )}
    >
      {children}
      <Chevron />
    </Link>
  );
}

/* ── Hero copy: transitions.dev "texts reveal", run once on mount ────── */
export function HeroCopy({ children }: { children: React.ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    // Next frame, so the resting (hidden) styles paint first.
    const id = requestAnimationFrame(() => el.classList.add('is-shown'));
    return () => cancelAnimationFrame(id);
  }, []);
  return (
    <div ref={ref} className="t-stagger">
      {children}
    </div>
  );
}

/* ── FAQ: transitions.dev accordion ────────────────────────────────────── */
export function FaqItem({ q, children }: { q: string; children: React.ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="t-acc border-b border-border" data-open={open}>
      <button
        type="button"
        className="flex w-full items-center justify-between gap-6 py-5 text-left text-[16px] transition-colors duration-150 hover:text-foreground"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
      >
        {q}
        <span className="t-acc-chevron text-subtle">
          <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" className="size-4">
            <path d="M4 6.5L8 10.5L12 6.5" />
          </svg>
        </span>
      </button>
      <div className="t-acc-panel">
        <div className="t-acc-panel-inner">
          <div className="max-w-[60ch] pb-6 text-[15px] leading-relaxed text-muted-foreground">
            {children}
          </div>
        </div>
      </div>
    </div>
  );
}

/* ── Redaction: the raw narration, then exactly what sanitizeForLlm() makes
   of it. Reference numbers are dropped and phone-number UPI handles become a
   label; the counterparty name stays, because that is how the model tells a
   friend from a fuel pump. Wipes once, when scrolled to. */
type Seg = { text: string; as?: 'removed' | string };
const SEGMENTS: Seg[] = [
  { text: 'UPIAR/' },
  { text: '625125487845', as: 'removed' },
  { text: '/DR/Kanishka/SBIN/ ' },
  { text: '9125923638@ib', as: 'phone-handle' },
];

export function RedactionDemo() {
  return (
    <div className="space-y-6 font-mono text-[12.5px] leading-relaxed sm:text-[13.5px]">
      <div>
        <p className="lp-eyebrow mb-2 font-sans">On your screen</p>
        <p className="break-all text-foreground">
          {SEGMENTS.map((s) => s.text).join('')}
        </p>
      </div>
      <div>
        <p className="lp-eyebrow mb-2 font-sans">What the model receives</p>
        <p className="break-all text-muted-foreground">
          {SEGMENTS.map((s, i) => {
            if (!s.as) return <span key={i}>{s.text}</span>;
            const delay = 0.25 + i * 0.12;
            const removed = s.as === 'removed';
            return (
              <span key={i} className="relative inline-block align-bottom">
                {/* Holds the width of the original so the line never reflows. */}
                <span className="invisible">{removed ? s.text : s.as}</span>
                <motion.span
                  aria-hidden
                  className="absolute inset-y-[3px] right-0 left-0 origin-left rounded-[3px] bg-border-strong"
                  initial={{ scaleX: 0, opacity: 1 }}
                  whileInView={
                    removed
                      ? { scaleX: 1 }
                      : { scaleX: [0, 1, 1], opacity: [1, 1, 0] }
                  }
                  viewport={{ once: true, margin: '0px 0px -20% 0px' }}
                  transition={{ duration: removed ? 0.5 : 1.1, ease: EASE, delay }}
                />
                {!removed && (
                  <motion.span
                    className="absolute inset-0 text-primary"
                    initial={{ opacity: 0, filter: 'blur(2px)' }}
                    whileInView={{ opacity: 1, filter: 'blur(0px)' }}
                    viewport={{ once: true, margin: '0px 0px -20% 0px' }}
                    transition={{ duration: 0.35, ease: EASE, delay: delay + 0.6 }}
                  >
                    {s.as}
                  </motion.span>
                )}
                <span className="sr-only">{removed ? '(removed)' : s.as}</span>
              </span>
            );
          })}
        </p>
      </div>
    </div>
  );
}
