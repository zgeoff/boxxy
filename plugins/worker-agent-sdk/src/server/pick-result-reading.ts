import { USAGE_LIMIT_ERROR_PREFIXES } from '@anthropic-ai/claude-agent-sdk';
import type { ModelUsage, Reading, Usage } from '@boxxy/model';
import { match } from 'ts-pattern';
import { z } from 'zod';
import { isBehindTotals } from './is-behind-totals.ts';
import type { ModelTotals, SessionResult, SessionTotals } from './types.ts';

// the request's `outcomes` schema requires `result`, one of the step's outcomes
const structuredOutputSchema = z.object({
  result: z.object({ outcome: z.string(), value: z.unknown() }),
});

// Turns a session's result into the attempt's reading. `before` is what the session had spent when
// the attempt started, which a resumed session's totals include.
export function pickResultReading(result: SessionResult, before: SessionTotals): Reading {
  const usage = buildAttemptUsage(result, before);

  return match(result)
    .returnType<Reading>()
    .with({ subtype: 'success', is_error: false }, (success) => {
      const parsed = structuredOutputSchema.safeParse(success.structured_output);

      return parsed.success
        ? {
            kind: 'done',
            outcome: parsed.data.result.outcome,
            value: parsed.data.result.value,
            usage,
          }
        : { kind: 'failed', reason: 'the agent ended with no structured output', usage };
    })
    .with({ subtype: 'success', is_error: true }, (success) =>
      isUsageLimit(success.result)
        ? { kind: 'not-now', reason: `usage limit: ${success.result}`, usage }
        : { kind: 'failed', reason: success.result, usage },
    )
    .with({ subtype: 'error_max_structured_output_retries' }, () => ({
      kind: 'failed',
      reason: "the agent's output missed the outcome schema on every retry",
      usage,
    }))
    .with(
      { subtype: 'error_during_execution' },
      { subtype: 'error_max_turns' },
      { subtype: 'error_max_budget_usd' },
      (cut) => ({ kind: 'failed', reason: [cut.subtype, ...cut.errors].join(': '), usage }),
    )
    .exhaustive();
}

function buildAttemptUsage(result: SessionResult, before: SessionTotals): Usage {
  if (isBehindTotals(result, before)) {
    return { kind: 'unavailable' };
  }

  return {
    kind: 'reported',
    models: collectModelUsage(result.modelUsage, before.models),
    cost: { usd: result.total_cost_usd - before.costUSD, basis: 'list-price' },
  };
}

// Each model the attempt called, with the session's totals less those it started from. The
// record's input count includes the cache reads and writes, which the SDK counts apart.
function collectModelUsage(after: ModelTotals, before: ModelTotals): ModelUsage[] {
  return Object.entries(after).flatMap(([model, totals]) => {
    const earlier = before[model];
    const input = totals.inputTokens - (earlier?.inputTokens ?? 0);
    const output = totals.outputTokens - (earlier?.outputTokens ?? 0);
    const cacheRead = totals.cacheReadInputTokens - (earlier?.cacheReadInputTokens ?? 0);
    const cacheWrite = totals.cacheCreationInputTokens - (earlier?.cacheCreationInputTokens ?? 0);

    if (input + output + cacheRead + cacheWrite === 0) {
      return [];
    }

    return [
      {
        provider: 'anthropic',
        model,
        inputTokens: input + cacheRead + cacheWrite,
        outputTokens: output,
        cacheReadInputTokens: cacheRead,
        cacheWriteInputTokens: cacheWrite,
      },
    ];
  });
}

function isUsageLimit(message: string): boolean {
  return USAGE_LIMIT_ERROR_PREFIXES.some((prefix) => message.startsWith(prefix));
}
