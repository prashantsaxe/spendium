'use client';

import { ArrowDown, ArrowUp, Plus } from 'lucide-react';
import { ConfidenceIndicator } from '@/components/confidence-indicator';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Popover,
  PopoverContent,
  PopoverDescription,
  PopoverHeader,
  PopoverTitle,
  PopoverTrigger,
} from '@/components/ui/popover';
import { Skeleton } from '@/components/ui/skeleton';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { CATEGORY_PALETTE } from '@/lib/categories';
import { NUMERIC_CLASS } from '@/lib/format';

function Section({
  title,
  note,
  children,
}: {
  title: string;
  note?: string;
  children: React.ReactNode;
}) {
  return (
    <section>
      <h2 className="text-[16px] font-semibold">{title}</h2>
      {note ? (
        <p className="mt-1 text-[13px] text-muted-foreground">{note}</p>
      ) : null}
      <div className="mt-4">{children}</div>
    </section>
  );
}

function CategoryDot({ name, color }: { name: string; color: string }) {
  return (
    <span className="inline-flex items-center gap-2 text-[13px]">
      <span
        aria-hidden
        className="size-2 shrink-0 rounded-full"
        style={{ backgroundColor: color }}
      />
      {name}
    </span>
  );
}

const SAMPLE_ROWS = [
  {
    date: '01 Sep 2026',
    particulars: 'RENT/SEP/OWNER',
    category: CATEGORY_PALETTE[0]!,
    amount: '₹18,000.00',
    confidence: 'rule' as const,
  },
  {
    date: '12 Sep 2026',
    particulars: 'UPI/COFFEEHOUSE',
    category: CATEGORY_PALETTE[1]!,
    amount: '₹320.00',
    confidence: 'ai' as const,
  },
  {
    date: '21 Sep 2026',
    particulars: 'UPI/METROCARD',
    category: CATEGORY_PALETTE[2]!,
    amount: '₹500.00',
    confidence: 'review' as const,
  },
];

export default function KitchenSinkPage() {
  return (
    <main className="mx-auto flex w-full max-w-3xl flex-col gap-8 px-8 py-8">
      <header>
        <h1 className="text-[20px] font-semibold">Spendium UI — kitchen sink</h1>
        <p className="mt-2 text-[14px] text-muted-foreground">
          Every component and state, light mode. Tokens live in globals.css.
        </p>
      </header>

      <Section title="Buttons" note="All variants, disabled states, sizes, icon usage. Radius 6px.">
        <div className="flex flex-wrap items-center gap-3">
          <Button>Primary</Button>
          <Button variant="secondary">Secondary</Button>
          <Button variant="outline">Outline</Button>
          <Button variant="ghost">Ghost</Button>
          <Button variant="destructive">Destructive</Button>
          <Button variant="link">Link</Button>
        </div>
        <div className="mt-3 flex flex-wrap items-center gap-3">
          <Button disabled>Primary</Button>
          <Button variant="secondary" disabled>
            Secondary
          </Button>
          <Button variant="outline" disabled>
            Outline
          </Button>
          <Button variant="ghost" disabled>
            Ghost
          </Button>
        </div>
        <div className="mt-3 flex flex-wrap items-center gap-3">
          <Button size="xs">Extra small</Button>
          <Button size="sm">Small</Button>
          <Button size="default">Default</Button>
          <Button size="lg">Large</Button>
          <Button>
            <Plus width={16} height={16} strokeWidth={1.5} />
            New rule
          </Button>
        </div>
      </Section>

      <Section title="Inputs" note="Default, placeholder, disabled, error. Radius 6px, border-strong.">
        <div className="grid max-w-sm gap-4">
          <div className="grid gap-2">
            <Label htmlFor="kitchen-input">Label</Label>
            <Input id="kitchen-input" placeholder="Placeholder text" />
          </div>
          <Input defaultValue="Disabled input" disabled />
          <div className="grid gap-2">
            <Input aria-invalid placeholder="Invalid input" />
            <p className="text-[12px] text-negative">
              Error text uses the negative token.
            </p>
          </div>
        </div>
      </Section>

      <Section title="Badges" note="Full radius, 12px text, quiet by default.">
        <div className="flex flex-wrap items-center gap-3">
          <Badge>Default</Badge>
          <Badge variant="secondary">Secondary</Badge>
          <Badge variant="outline">Outline</Badge>
          <Badge variant="destructive">Destructive</Badge>
          <Badge variant="ghost">Ghost</Badge>
          <Badge variant="link">Link</Badge>
        </div>
      </Section>

      <Section title="Cards" note="Surface on background, 12px radius, 20px padding, 1px ring — no shadow.">
        <Card className="max-w-sm">
          <CardHeader>
            <CardTitle>Card title</CardTitle>
            <CardDescription>
              Supporting description in muted 14px.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <p className="text-[13px]">
              Body detail sits at 13px. Numbers here would be tabular.
            </p>
          </CardContent>
          <CardFooter className="gap-2">
            <Button variant="outline" size="sm">
              Cancel
            </Button>
            <Button size="sm">Continue</Button>
          </CardFooter>
        </Card>
      </Section>

      <Section
        title="Table rows"
        note="13px text, 12px muted headers (no uppercase), 44px rows, right-aligned tabular amounts, dot + name categories."
      >
        <div className="overflow-hidden rounded-xl border border-border bg-surface">
          <Table className="text-[13px]">
            <TableHeader>
              <TableRow>
                <TableHead className="h-10 text-[12px] text-muted-foreground">
                  Date
                </TableHead>
                <TableHead className="h-10 text-[12px] text-muted-foreground">
                  Particulars
                </TableHead>
                <TableHead className="h-10 text-[12px] text-muted-foreground">
                  Category
                </TableHead>
                <TableHead className="h-10 text-right text-[12px] text-muted-foreground">
                  Amount
                </TableHead>
                <TableHead className="h-10 text-[12px] text-muted-foreground">
                  Confidence
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {SAMPLE_ROWS.map((row) => (
                <TableRow key={row.particulars} className="h-11">
                  <TableCell className="tabular-nums">{row.date}</TableCell>
                  <TableCell>{row.particulars}</TableCell>
                  <TableCell>
                    <CategoryDot
                      name={row.category.name}
                      color={row.category.color}
                    />
                  </TableCell>
                  <TableCell className={NUMERIC_CLASS}>{row.amount}</TableCell>
                  <TableCell>
                    <ConfidenceIndicator state={row.confidence} />
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      </Section>

      <Section
        title="Category dot + name"
        note="Defined once in lib/categories.ts. Dots only — color never fills large areas."
      >
        <div className="flex flex-wrap items-center gap-x-6 gap-y-3">
          {CATEGORY_PALETTE.map((category) => (
            <CategoryDot key={category.name} {...category} />
          ))}
        </div>
      </Section>

      <Section
        title="Delta indicators"
        note="Positive/negative colors are reserved for changes and anomalies — never normal amounts."
      >
        <div className="flex flex-col gap-2 text-[13px]">
          <span className="inline-flex items-center gap-1 text-positive">
            <ArrowUp width={16} height={16} strokeWidth={1.5} />
            <span className="tabular-nums">18%</span>
            <span className="text-muted-foreground">vs last month</span>
          </span>
          <span className="inline-flex items-center gap-1 text-negative">
            <ArrowDown width={16} height={16} strokeWidth={1.5} />
            <span className="tabular-nums">6%</span>
            <span className="text-muted-foreground">vs last month</span>
          </span>
        </div>
      </Section>

      <Section title="Skeletons" note="Loading uses skeletons, never spinners.">
        <div className="flex max-w-sm flex-col gap-3">
          <Skeleton className="h-4 w-3/4" />
          <Skeleton className="h-4 w-1/2" />
          <Skeleton className="h-24 w-full" />
          <div className="flex items-center gap-3">
            <Skeleton className="size-10" />
            <div className="flex-1 space-y-2">
              <Skeleton className="h-3 w-2/3" />
              <Skeleton className="h-3 w-1/3" />
            </div>
          </div>
        </div>
      </Section>

      <Section
        title="Confidence indicator"
        note="The signature detail: shape carries the state, tooltip explains it, click opens chat."
      >
        <div className="flex items-center gap-6">
          <div className="flex flex-col items-center gap-2">
            <ConfidenceIndicator state="rule" />
            <span className="text-[12px] text-muted-foreground">
              Rule-matched
            </span>
          </div>
          <div className="flex flex-col items-center gap-2">
            <ConfidenceIndicator state="ai" />
            <span className="text-[12px] text-muted-foreground">
              AI-guessed
            </span>
          </div>
          <div className="flex flex-col items-center gap-2">
            <ConfidenceIndicator state="review" />
            <span className="text-[12px] text-muted-foreground">
              Needs review
            </span>
          </div>
        </div>
        <p className="mt-4 max-w-xl text-[13px] text-muted-foreground">
          Icon shape (dot / sparkles / alert) carries the state so it works
          without color; each has a tooltip. Clicking opens the chat correction
          flow for that transaction — wired in Phase 2.
        </p>
      </Section>

      <Section
        title="Dialog & popover"
        note="Floating elements: 12px radius, soft shadow allowed."
      >
        <div className="flex flex-wrap items-center gap-3">
          <Dialog>
            <DialogTrigger render={<Button variant="outline">Open dialog</Button>} />
            <DialogContent>
              <DialogHeader>
                <DialogTitle>Dialog title</DialogTitle>
                <DialogDescription>
                  A short description of what this dialog does.
                </DialogDescription>
              </DialogHeader>
              <p className="text-[13px]">
                Body copy is 14px by default, 13px where detail gets dense.
              </p>
              <DialogFooter>
                <DialogClose render={<Button variant="ghost">Cancel</Button>} />
                <DialogClose render={<Button>Confirm</Button>} />
              </DialogFooter>
            </DialogContent>
          </Dialog>

          <Popover>
            <PopoverTrigger render={<Button variant="outline">Open popover</Button>} />
            <PopoverContent>
              <PopoverHeader>
                <PopoverTitle>Popover title</PopoverTitle>
                <PopoverDescription>One supporting line.</PopoverDescription>
              </PopoverHeader>
              <p className="px-1 text-[13px]">
                Popovers hold short, inline content.
              </p>
            </PopoverContent>
          </Popover>
        </div>
      </Section>
    </main>
  );
}
