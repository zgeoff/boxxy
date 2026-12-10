import type { Usage } from '@boxxy/model';

// A reading's usage replaces the stored usage, unless it is `unavailable` or its token total is
// lower, so a reading that can't see the usage never erases a known one, a known zero included.
export function pickUsage(stored: Usage | null, reported: Usage): Usage {
  if (stored === null) {
    return reported;
  }

  if (reported.kind === 'unavailable') {
    return stored;
  }

  return getTokenTotal(reported) < getTokenTotal(stored) ? stored : reported;
}

function getTokenTotal(usage: Usage): number {
  if (usage.kind === 'unavailable') {
    return 0;
  }

  return usage.models.reduce((total, model) => total + model.inputTokens + model.outputTokens, 0);
}
