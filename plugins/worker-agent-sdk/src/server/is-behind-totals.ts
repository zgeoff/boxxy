import type { SessionResult, SessionTotals } from './types.ts';

// Whether the result reports less than the session had spent before it, as a crashed query's
// zeroed totals do. Its totals then say nothing about what the attempt spent.
export function isBehindTotals(result: SessionResult, before: SessionTotals): boolean {
  if (result.total_cost_usd < before.costUSD) {
    return true;
  }

  return Object.entries(before.models).some(([model, earlier]) => {
    const totals = result.modelUsage[model];

    return (
      totals === undefined ||
      totals.inputTokens < earlier.inputTokens ||
      totals.outputTokens < earlier.outputTokens ||
      totals.cacheReadInputTokens < earlier.cacheReadInputTokens ||
      totals.cacheCreationInputTokens < earlier.cacheCreationInputTokens
    );
  });
}
