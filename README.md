# Spendium

**Live Demo:** [spendium-cyan.vercel.app](https://spendium-cyan.vercel.app)

A **privacy-first, agentic personal finance ledger** built with Next.js 16, React 19, TypeScript, and PostgreSQL (Drizzle ORM / Neon). Upload bank statement PDFs — including **password-protected SBI/bank statements** — and Spendium parses them in memory, strips identifiers before calling any LLM, applies your learned rules first, detects anomalies in code, and lets a constrained copilot turn natural-language corrections into reusable rules.

---

## Core Design Principles

**Rules first, AI second, math in code.**

```mermaid
flowchart LR
  PDF["Bank Statement PDF\n(≤ 4 MB, in memory)"] --> RL["Per-user Rate Limit\n(10 uploads/hr)"]
  RL --> HASH["SHA-256 file_hash\n(409 on exact duplicate)"]
  HASH --> UNLOCK["In-memory Decrypt\n(optional password)"]
  UNLOCK --> PARSE["Layout-aware PDF Parser\n(pdfjs-dist)"]
  PARSE --> RULES["Local Rule Matcher\n(matchRules)"]
  RULES -->|matched| TX["DB Transaction\n(onConflictDoNothing\non fingerprint)"]
  RULES -->|unmatched| SAN["PII Sanitizer\n(strip refs & handles)"]
  SAN --> LLM["Batched LLM Categorizer\n(dynamic few-shot + fallback chain)"]
  LLM --> GUARD["Zod Enum + Confidence Gate\n+ peerEvidenceOk Guard"]
  LLM -.->|JSON to stdout/stderr| TEL["Structured LLM Telemetry"]
  GUARD --> TX
```

---

## What We Built

### 1. Password-Protected PDF Support (e.g., SBI Statements)
- Encrypted PDFs are unlocked **strictly in memory** via `pdfjs-dist` (`data.slice()` avoids worker buffer detachment on retries).
- [`classifyPdfError`](src/lib/pdf-extract.ts) distinguishes `PASSWORD_REQUIRED` and `INCORRECT_PASSWORD` via `pdfjs.PasswordResponses`.
- [`POST /api/upload`](src/app/api/upload/route.ts) accepts an optional `password` form field (max `256` chars) and returns structured `{ error, code }` (`422`) in both JSON and NDJSON streams.
- [`UploadFlow`](src/components/upload/upload-flow.tsx) prompts inline **without re-selecting the file**, includes a show/hide toggle, SBI format hint, wrong-password feedback, and clears the password from React state immediately on submit.
- Passwords are **never stored, never logged, and never sent to any LLM**.

### 2. Eval & Benchmark Suite (`scripts/eval.ts`)
Unit tests verify code; evals verify **AI accuracy, guardrail safety, and cost**. [`scripts/eval.ts`](scripts/eval.ts) runs against a synthetic, PII-free 3-month dataset ([`tests/fixtures/eval-statements.json`](tests/fixtures/eval-statements.json), 60 labeled transactions including overlapping vendors, small UPI debits, and `Peer Transfers` trap rows).

- **Offline mode** (`pnpm eval -- --offline`): runs in CI with zero API cost — measures rules-first token/cost savings over 3 months and adversarial `peerEvidenceOk` guard effectiveness.
- **Live mode** (`pnpm eval`): runs the real configured LLM provider chain and reports accuracy, abstention rate (`Unknown`), wrong-applied rate, latency, cost, and live `Peer Transfers` false positives.

**Offline rules-first simulation (60 rows across 3 months):**

| Month | Total Rows | Rule Hits | Sent to LLM | Hit Rate | Est. Input Tokens (No Rules) | Est. Input Tokens (With Rules) | Token Savings | Est. Cost (USD) |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Month 1 | 20 | 0 | 20 | 0.0% | 648 | 648 | 0.0% | `$0.000241` |
| Month 2 | 20 | 14 | 6 | 70.0% | 645 | 526 | 18.4% | `$0.000105` |
| Month 3 | 20 | 16 | 4 | 80.0% | 644 | 503 | 21.9% | `$0.000086` |
| **Total** | **60** | **30** | **30** | **50.0%** | **1937** | **1677** | **13.4%** | — |

**Adversarial `Peer Transfers` evidence guard simulation:**

| Configuration | Trap Rows | False Positives | FP Rate |
| --- | ---: | ---: | ---: |
| Without `peerEvidenceOk` | 4 | 4 | 100.0% |
| With `peerEvidenceOk` | 4 | 0 | 0.0% |

**Live LLM run (`groq / openai/gpt-oss-120b`):**
- **Overall accuracy:** `52/60` (**86.7%**)
- **Abstained to `Unknown`:** `2` (`3.3%`)
- **Wrong applied:** `6` (`10.0%`)
- **Live `Peer Transfers` FP rate:** `0/1` (**0.0%**)
- **Latency / Cost:** `3,516ms`, `1,849` input / `2,618` output tokens (`$0.001848` est.)

### 3. Idempotent Statement & Transaction Deduplication
Re-uploading the same PDF or overlapping monthly statements never double-inserts rows ([`src/lib/dedup.ts`](src/lib/dedup.ts), [`drizzle/0005_dedup_hashes.sql`](drizzle/0005_dedup_hashes.sql)):

1. **Exact file dedup (`statements.file_hash`):** SHA-256 hash of raw PDF bytes checked **before parsing or LLM calls**. Exact re-uploads return **`409 Conflict`** immediately (zero wasted tokens).
2. **Row-level dedup (`transactions.fingerprint`):** SHA-256 of `date | type | amount.toFixed(2) | matchKey | occurrenceIndex`. Including the 0-based `occurrenceIndex` preserves legitimate same-day identical charges (e.g., two ₹120 coffees) while skipping already-ingested rows from overlapping statements via targetless `.onConflictDoNothing()` inside `db.transaction(...)`.
3. **Partial unique indexes:** Both columns are nullable with `WHERE ... IS NOT NULL` partial unique indexes so older rows remain valid.
4. **UI feedback:** The upload summary displays how many duplicate rows were automatically skipped.

### 4. Rate Limiting (`src/lib/rate-limit.ts`)
Per-user sliding-window limits run right after authentication:
- **`POST /api/upload`:** `10` statements / hour per user (also deters PDF password brute-forcing)
- **`POST /api/chat`:** `30` messages / minute per user

Over-quota requests return `429` with `Retry-After`, `X-RateLimit-Limit`, `X-RateLimit-Remaining`, and `X-RateLimit-Reset` headers. Uses a `RateLimitStore` interface (in-memory `Map` default; swap in Upstash/Redis for strict multi-instance limits).

### 5. Structured LLM Telemetry & Where It Is Stored
Every attempt inside [`withLlmFallback`](src/lib/llm-provider.ts) emits a single-line JSON log via [`emitLlmTelemetry`](src/lib/llm-telemetry.ts):

```json
{"event":"llm_call","timestamp":"2026-12-20T09:36:08.657Z","label":"categorize","provider":"groq","model":"openai/gpt-oss-120b","attempt":1,"fallbackUsed":false,"durationMs":744,"outcome":"success","inputTokens":509,"outputTokens":260,"estimatedCostUsd":0.000232}
```

**Where telemetry goes:**
- Telemetry is **not** saved to PostgreSQL or written to a file — it is emitted to **stdout / stderr** (`console.log` for `success`, `console.warn` for `fallback`, `console.error` for `error`).
- **Locally:** printed in your terminal output.
- **On Vercel:** captured in **Runtime Logs** (attach a Log Drain such as Axiom, Better Stack, Datadog, or Grafana Loki for long-term storage/dashboards).
- **Self-hosted / Docker:** captured by your host or container log collector.

### 6. Dynamic Per-User Few-Shot Prompting
[`buildFewShotExamples`](src/lib/llm-categorize.ts) injects up to **8** of the user's confirmed, high-confidence, non-conflicting `categorize` rules directly into the prompt (pre-normalized pattern + optional direction + enum category only — never raw notes). New users fall back to a small default example set.

### 7. Deterministic Anomaly Detection & Copilot Tool
[`src/lib/anomalies.ts`](src/lib/anomalies.ts) computes anomalies purely in code (zero LLM math):
- **Duplicate charges:** same normalized vendor and identical debit amount within 48 hours.
- **Recurring subscriptions:** ≥ 3 debits with monthly cadence (25–35 days apart) and stable amount (±10%).
- **Spend outliers:** per-category debit spikes via modified z-score (`0.6745 × (x − median) / MAD ≥ 3.5`, min 5 samples).

Exposed to the copilot as the read-only **`detect_anomalies`** tool so natural-language questions (*"Are there any duplicate charges?"*) are answered strictly from code-computed results.

### 8. Scheduled Privacy Cleanup Cron
- At upload time, only sanitized extracted table text is saved in `statements.raw_text` with `raw_text_expires_at = now + 14 days` (`RAW_TEXT_TTL_DAYS = 14`).
- [`vercel.json`](vercel.json) runs `GET /api/cron/cleanup-expired` daily at **`30 21 * * *`** (21:30 UTC / **3:00 AM IST**), authenticated via `Authorization: Bearer $CRON_SECRET`.
- Clears only `raw_text` (`SET raw_text = NULL WHERE raw_text IS NOT NULL AND raw_text_expires_at < NOW()`). Your `transactions`, `rules`, `settlements`, charts, totals, and dedup `file_hash` stay untouched.

### 9. UI & Design System
- **Theme:** Pure Obsidian (`#09090b`), charcoal surfaces (`#111113` / `#18181b`), crisp zinc hairlines (`#27272a`), and Emerald accent (`#34d399`).
- **Typography:** **Fraunces** (`opsz` + `SOFT` optical serif) for display titles and lining tabular figures, **DM Sans** for UI text, and **JetBrains Mono** for UPI narrations, rules, and code previews.
- **Minimal logo:** three clean ledger lines (last in emerald) in both [`logo.tsx`](src/components/shell/logo.tsx) and [`icon.svg`](src/app/icon.svg).

---

## Privacy & Guardrails Summary

- **Pre-LLM PII redaction ([`src/lib/sanitize-for-llm.ts`](src/lib/sanitize-for-llm.ts)):** Strips 9+ digit reference/account numbers, bank suffixes after `@`, and replaces phone/QR UPI handles with `phone-handle` / `qr-handle`. Categorization sends cleaned `description`, `type`, and `amount` — never account numbers, dates, or raw handles. Echoed rows in chat are re-sanitized at the prompt boundary.
- **Schema & confidence gating:** Strict Zod `CATEGORIES` enum rejects invalid model output; `medium` confidence is flagged; `low` becomes `Unknown` and is flagged; `Peer Transfers` requires evidence (`peerEvidenceOk`).
- **Constrained copilot agent:** `stopWhen: stepCountIs(5)`, 1-exchange context window (`CONTEXT_MAX_MESSAGES = 2`, truncated at `4000` chars), `RECENT_ROWS_PROMPT_CAP = 40`, typed scope state machine (`set_scope`), deterministic sums (`query_transactions`), safe `bulk_categorize` defaults (undecided rows only), and conflict-safe `planRuleChange` (records `alternates` instead of silently overwriting rules).
- **Auth & isolation:** Every API route requires a `better-auth` session and scopes queries/writes to `session.user.id`. Rules created via UI enforce `MIN_PATTERN_LENGTH = 3`.

---

## CI Workflow (`.github/workflows/ci.yml`)

Runs on every push (`master` / `main`) and pull request:
1. `pnpm install --frozen-lockfile`
2. `pnpm lint` (0 errors)
3. `pnpm test` (`166` total: `149` pass, `0` fail, `17` skipped — tests requiring the gitignored real-statement `union-bank-75.layout.json` fixture skip cleanly on clean checkouts)
4. `pnpm eval -- --offline`
5. `pnpm exec next build` (with a placeholder `DATABASE_URL` so module-load checks pass without opening a DB connection)

---

## Getting Started

### Prerequisites
- Node.js 20+ (tested on Node 22)
- `pnpm@10.25.0`
- PostgreSQL — **Neon** (recommended for Vercel + Drizzle; pick Singapore region to match `sin1`) or local PostgreSQL

### 1. Install dependencies
```bash
pnpm install --frozen-lockfile
```

### 2. Configure `.env`
Create `.env` in the repo root (already gitignored via `.env*`):

| Variable | Required | Description |
| --- | --- | --- |
| `DATABASE_URL` | Yes | PostgreSQL connection string (Neon pooled URL recommended in production) |
| `BETTER_AUTH_SECRET` | Yes | Random secret for session signing (`openssl rand -base64 32`) |
| `BETTER_AUTH_URL` | Yes | App base URL (`http://localhost:3000` locally, `https://<domain>` in prod) |
| `CRON_SECRET` | Prod | Bearer token protecting `/api/cron/cleanup-expired` (`openssl rand -base64 32`) |
| `GEMINI_API_KEY` | One LLM key | Google Gemini OpenAI-compatible API key |
| `GEMINI31_API_KEY` | Optional | Separate quota bucket for `gemini-3.1-flash-lite` |
| `GROQ_API_KEY` | Optional | Groq Cloud API key |
| `CEREBRAS_API_KEY` | Optional | Cerebras Cloud API key |
| `OPENROUTER_API_KEY` | Optional | OpenRouter API key |
| `PROVIDER_FALLBACK_ORDER` | Optional | Comma-separated chain (default: `gemini,gemini31,groq,openrouter`) |
| `DATABASE_POOL_MAX` | Optional | Override PG pool size (defaults: `10` locally, `3` on Vercel) |
| `LLM_DEBUG` | Optional | Set to `1` to log raw LLM responses & attempt failures |

*(You can also link a Neon project directly with the Neon CLI — `neon init` writes `DATABASE_URL` and creates `neon.ts`.)*

### 3. Run migrations & start
```bash
pnpm db:migrate          # Apply Drizzle migrations 0000–0005 (also runs on predev/prebuild)
pnpm db:seed             # Optional: seed sample data
pnpm dev                 # Start at http://localhost:3000
```

### Useful commands
```bash
pnpm lint                # Run ESLint
pnpm test                # Run unit tests (node:test via tsx)
pnpm eval -- --offline   # Run offline benchmark (rules-first savings + Peer Transfers guard)
pnpm eval                # Run live benchmark against configured LLM provider(s)
pnpm db:cleanup-expired  # Run expired raw-text cleanup manually
pnpm build               # Migrate + production Next.js build
```

---

## Deploying on Vercel

1. Set the **Production Branch** to `master` (or `develop`).
2. Add the environment variables above in **Project Settings → Environment Variables** (use your live `https://<app>.vercel.app` URL for `BETTER_AUTH_URL` and a real random `CRON_SECRET`).
3. [`vercel.json`](vercel.json) automatically configures region `sin1` (Singapore) and the daily cleanup cron (`/api/cron/cleanup-expired` at `30 21 * * *`).
4. `prebuild` runs `pnpm db:migrate` on production builds (skipped automatically on preview deployments).

---

## Stack & Routes

- **Stack:** Next.js 16 (App Router), React 19, TypeScript, Tailwind CSS v4, shadcn / Base UI, Recharts, Framer Motion, TanStack Query, Zustand, PostgreSQL / Neon, Drizzle ORM, `better-auth`, Vercel AI SDK (`@ai-sdk/openai-compatible`), `pdfjs-dist`, Zod
- **Pages:** `/` (landing), `/sign-in`, `/sign-up`, `/dashboard` (overview), `/dashboard/review`, `/dashboard/transactions`, `/dashboard/rules`
- **API routes:** `/api/upload`, `/api/chat`, `/api/rules`, `/api/rules/[id]`, `/api/settlements`, `/api/settlements/[id]`, `/api/transactions`, `/api/statements`, `/api/auth/[...all]`, `/api/cron/cleanup-expired`
