export interface ModelPricing {
  /** USD per 1M input tokens */
  inputPerMillion: number;
  /** USD per 1M output tokens */
  outputPerMillion: number;
}

/**
 * Approximate public pricing (USD per 1M tokens) for cost telemetry.
 * Free-tier usage is still valued at list price so savings from rules-first
 * matching remain comparable across providers.
 */
export const MODEL_PRICING: Record<string, ModelPricing> = {
  'gemini-3.5-flash-lite': { inputPerMillion: 0.1, outputPerMillion: 0.4 },
  'gemini-3.1-flash-lite': { inputPerMillion: 0.1, outputPerMillion: 0.4 },
  'gemini-2.5-flash': { inputPerMillion: 0.15, outputPerMillion: 0.6 },
  'gemini-2.5-flash-lite': { inputPerMillion: 0.1, outputPerMillion: 0.4 },
  'openai/gpt-4o-mini': { inputPerMillion: 0.15, outputPerMillion: 0.6 },
  'gpt-4o-mini': { inputPerMillion: 0.15, outputPerMillion: 0.6 },
  'openai/gpt-oss-120b': { inputPerMillion: 0.15, outputPerMillion: 0.6 },
  'gpt-oss-120b': { inputPerMillion: 0.15, outputPerMillion: 0.6 },
};

export interface LlmCallEvent {
  event: 'llm_call';
  timestamp: string;
  label: string;
  provider: string;
  model: string;
  attempt: number;
  fallbackUsed: boolean;
  durationMs: number;
  outcome: 'success' | 'fallback' | 'error';
  inputTokens?: number;
  outputTokens?: number;
  estimatedCostUsd?: number;
  errorStatus?: string;
}

export function estimateCostUsd(
  model: string,
  inputTokens: number | undefined,
  outputTokens: number | undefined,
): number | undefined {
  if (inputTokens === undefined && outputTokens === undefined) return undefined;
  const pricing = MODEL_PRICING[model];
  if (!pricing) return undefined;
  const inCost = ((inputTokens ?? 0) / 1_000_000) * pricing.inputPerMillion;
  const outCost = ((outputTokens ?? 0) / 1_000_000) * pricing.outputPerMillion;
  return Number((inCost + outCost).toFixed(6));
}

/**
 * Extract token usage from Vercel AI SDK results without coupling to a single
 * SDK response shape (`inputTokens`/`outputTokens` or `promptTokens`/`completionTokens`).
 */
export function extractTokenUsage(result: unknown): {
  inputTokens?: number;
  outputTokens?: number;
} {
  if (typeof result !== 'object' || result === null) return {};
  const usage = (result as { usage?: Record<string, unknown> }).usage;
  if (typeof usage !== 'object' || usage === null) return {};
  const input =
    typeof usage.inputTokens === 'number'
      ? usage.inputTokens
      : typeof usage.promptTokens === 'number'
        ? usage.promptTokens
        : undefined;
  const output =
    typeof usage.outputTokens === 'number'
      ? usage.outputTokens
      : typeof usage.completionTokens === 'number'
        ? usage.completionTokens
        : undefined;
  return {
    ...(input !== undefined ? { inputTokens: input } : {}),
    ...(output !== undefined ? { outputTokens: output } : {}),
  };
}

export function formatLlmTelemetry(event: LlmCallEvent): string {
  return JSON.stringify(event);
}

export function emitLlmTelemetry(
  event: Omit<LlmCallEvent, 'event' | 'timestamp'>,
  sink: (line: string) => void = (line) => {
    if (event.outcome === 'error') console.error(line);
    else if (event.outcome === 'fallback') console.warn(line);
    else console.log(line);
  },
): LlmCallEvent {
  const full: LlmCallEvent = {
    event: 'llm_call',
    timestamp: new Date().toISOString(),
    ...event,
  };
  sink(formatLlmTelemetry(full));
  return full;
}
