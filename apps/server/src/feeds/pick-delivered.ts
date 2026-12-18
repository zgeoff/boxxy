import type { Sourced } from '@boxxy/dispatch';
import type { Delivered } from '@boxxy/kit/server';

// The first answer that fits: a retry, then a refusal, then the new items of every source. One
// source's failure leaves the others' items filed, and the answer names only the failures.
export function pickDelivered(results: readonly Sourced[]): Delivered {
  const retries = results.flatMap((result) => (result.kind === 'retry' ? [result.reason] : []));

  if (retries.length > 0) {
    return { kind: 'retry', reason: retries.join('; ') };
  }

  const refusals = results.flatMap((result) => (result.kind === 'refused' ? [result.reason] : []));

  if (refusals.length > 0) {
    return { kind: 'refused', reason: refusals.join('; ') };
  }

  return {
    kind: 'filed',
    items: results.flatMap((result) => (result.kind === 'filed' ? result.items : [])),
  };
}
