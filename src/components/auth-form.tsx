'use client';

import { useMutation } from '@tanstack/react-query';
import { AnimatePresence, motion } from 'framer-motion';
import { CircleAlert } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { AuthShowcase } from '@/components/auth/auth-showcase';
import { Wordmark } from '@/components/shell/logo';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { authClient } from '@/lib/auth-client';
import { EASE } from '@/lib/motion';

interface AuthFormProps {
  mode: 'sign-in' | 'sign-up';
}

const COPY = {
  'sign-in': {
    title: 'Welcome back',
    lede: 'Sign in to pick up where your ledger left off.',
    submit: 'Sign in',
    pending: 'Signing in…',
    switchText: 'New to Spendium?',
    switchLink: 'Create an account',
    switchHref: '/sign-up',
  },
  'sign-up': {
    title: 'Start your ledger',
    lede: 'Upload a statement and Spendium sorts it. Correct it once, and it remembers.',
    submit: 'Create account',
    pending: 'Creating your account…',
    switchText: 'Already have an account?',
    switchLink: 'Sign in',
    switchHref: '/sign-in',
  },
} as const;

/** Better Auth's messages are written for developers; say what to do. */
function friendlyError(message: string, mode: AuthFormProps['mode']): string {
  const m = message.toLowerCase();
  if (m.includes('invalid email or password') || m.includes('invalid password') || m.includes('user not found'))
    return 'That email and password don’t match. Check both and try again.';
  if (m.includes('already exists')) return 'There’s already an account with that email. Sign in instead.';
  if (m.includes('password') && m.includes('short')) return 'Use a password of at least 8 characters.';
  if (m.includes('fetch') || m.includes('network')) return 'Couldn’t reach Spendium. Check your connection and try again.';
  return mode === 'sign-in' ? 'Couldn’t sign you in. Try again in a moment.' : message;
}

export function AuthForm({ mode }: AuthFormProps) {
  const router = useRouter();
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const copy = COPY[mode];
  const isSignIn = mode === 'sign-in';

  const mutation = useMutation({
    mutationFn: async () => {
      const result = isSignIn
        ? await authClient.signIn.email({ email, password })
        : await authClient.signUp.email({ email, password, name: name || email.split('@')[0] });
      if (result.error) throw new Error(result.error.message ?? 'Authentication failed');
      return result.data;
    },
    onSuccess: () => {
      router.push('/dashboard');
      router.refresh();
    },
  });

  return (
    <main className="grid min-h-dvh bg-background xl:grid-cols-[minmax(460px,0.9fr)_1.1fr]">
      <div className="flex flex-col px-6 py-6 sm:px-10">
        <Link href="/" className="w-fit rounded-md outline-none focus-visible:ring-3 focus-visible:ring-ring/50">
          <Wordmark />
        </Link>

        <div className="mx-auto w-full max-w-[360px] flex-1 pt-[max(3rem,calc(50dvh-15rem))] pb-12">
          <h1 className="page-title text-[30px] leading-tight">{copy.title}</h1>
          <p className="mt-2 text-[14px] text-muted-foreground">{copy.lede}</p>

          <form
            className="mt-8 flex flex-col gap-4"
            onSubmit={(event) => {
              event.preventDefault();
              mutation.mutate();
            }}
          >
            {!isSignIn && (
              <Field id="name" label="Name">
                <Input
                  id="name"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  autoComplete="name"
                  placeholder="What should we call you?"
                  className="h-10 bg-surface px-3"
                />
              </Field>
            )}
            <Field id="email" label="Email">
              <Input
                id="email"
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                autoComplete="email"
                placeholder="you@example.com"
                required
                aria-invalid={mutation.isError || undefined}
                className="h-10 bg-surface px-3"
              />
            </Field>
            <Field id="password" label="Password" hint={isSignIn ? undefined : 'At least 8 characters'}>
              <Input
                id="password"
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                autoComplete={isSignIn ? 'current-password' : 'new-password'}
                minLength={8}
                required
                aria-invalid={mutation.isError || undefined}
                className="h-10 bg-surface px-3"
              />
            </Field>

            <AnimatePresence initial={false}>
              {mutation.isError && (
                <motion.p
                  role="alert"
                  initial={{ opacity: 0, height: 0 }}
                  animate={{ opacity: 1, height: 'auto' }}
                  exit={{ opacity: 0, height: 0 }}
                  transition={{ duration: 0.25, ease: EASE }}
                  className="flex items-start gap-2 overflow-hidden text-[13px] text-foreground"
                >
                  <CircleAlert className="mt-0.5 size-3.5 shrink-0 text-negative" />
                  {friendlyError(mutation.error.message, mode)}
                </motion.p>
              )}
            </AnimatePresence>

            <Button type="submit" size="lg" disabled={mutation.isPending} className="pressable mt-2 h-10 text-[14px]">
              {mutation.isPending ? copy.pending : copy.submit}
            </Button>
          </form>

          <p className="mt-6 text-[13px] text-muted-foreground">
            {copy.switchText}{' '}
            <Link href={copy.switchHref} className="text-foreground underline-offset-4 hover:underline">
              {copy.switchLink}
            </Link>
          </p>
        </div>

        <p className="text-[12px] text-subtle">
          Phone numbers and payment handles are removed from bank text before any AI model sees it.
        </p>
      </div>

      <AuthShowcase />
    </main>
  );
}

function Field({
  id,
  label,
  hint,
  children,
}: {
  id: string;
  label: string;
  hint?: string;
  children: React.ReactNode;
}) {
  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex items-baseline justify-between">
        <Label htmlFor={id} className="text-[13px]">
          {label}
        </Label>
        {hint && <span className="text-[12px] text-subtle">{hint}</span>}
      </div>
      {children}
    </div>
  );
}
