import { match } from 'ts-pattern';
import { z } from 'zod';
import type { EvaluationVerdict, StartIntent } from './types.ts';

const verdictSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('hold'), reason: z.string() }),
  z.object({ kind: z.literal('end'), reason: z.string(), value: z.unknown().optional() }),
]);

// What the flow returned, else `waiting`. A waiting flow that nothing it started can still settle
// holds, under its first used-up key when it has one.
export function pickVerdict(returned: unknown, starts: readonly StartIntent[]): EvaluationVerdict {
  const parsed = verdictSchema.safeParse(returned);

  if (parsed.success) {
    return toEvaluationVerdict(parsed.data);
  }

  if (starts.some((start) => start.state === 'wanted' || start.state === 'going')) {
    return { kind: 'waiting' };
  }

  const usedUp = starts.find((start) => start.state === 'used-up');

  return usedUp === undefined
    ? { kind: 'hold', reason: 'nothing to wait for', key: null }
    : { kind: 'hold', reason: 'attempts used up', key: usedUp.key };
}

function toEvaluationVerdict(verdict: z.output<typeof verdictSchema>): EvaluationVerdict {
  return match(verdict)
    .returnType<EvaluationVerdict>()
    .with({ kind: 'hold' }, (held) => ({ kind: 'hold', reason: held.reason, key: null }))
    .with({ kind: 'end' }, (ended) =>
      ended.value === undefined
        ? { kind: 'end', reason: ended.reason }
        : { kind: 'end', reason: ended.reason, value: ended.value },
    )
    .exhaustive();
}
