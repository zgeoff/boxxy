import type { Usage } from '@boxxy/model';

// A reading's usage replaces the stored usage, unless its token total is lower. `unavailable` has a
// total of 0, so it never replaces a reported usage.
export function pickUsage(stored: Usage | null, reported: Usage): Usage {
  if (stored === null) {
    return reported;
  }

  return getTokenTotal(reported) < getTokenTotal(stored) ? stored : reported;
}

function getTokenTotal(usage: Usage): number {
  if (usage.kind === 'unavailable') {
    return 0;
  }

  return usage.models.reduce((total, model) => total + model.inputTokens + model.outputTokens, 0);
}
