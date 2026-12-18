import { match } from 'ts-pattern';
import { z } from 'zod';
import type { EvaluationVerdict, StartIntent } from './types.ts';

const verdictSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('hold'), reason: z.string(), retry: z.string().optional() }),
  z.object({ kind: z.literal('end'), reason: z.string(), value: z.unknown().optional() }),
]);

interface Waits {
  readonly starts: readonly StartIntent[];

  // a filed item is open, or the flow awaits a message
  readonly othersOpen: boolean;
}

// What the flow returned, else `waiting`. A waiting flow that nothing it started can still settle
// holds, under its first used-up key in intent order, with that key's reason, when it has one.
export function pickVerdict(
  returned: unknown,
  waits: Waits,
  usedUpReasons: ReadonlyMap<string, string>,
): EvaluationVerdict {
  const parsed = verdictSchema.safeParse(returned);

  if (parsed.success) {
    return toEvaluationVerdict(parsed.data);
  }

  if (
    waits.othersOpen ||
    waits.starts.some((start) => start.state === 'wanted' || start.state === 'going')
  ) {
    return { kind: 'waiting' };
  }

  const [usedUp] = usedUpReasons;

  return usedUp === undefined
    ? { kind: 'hold', reason: 'nothing to wait for', key: null }
    : { kind: 'hold', reason: usedUp[1], key: usedUp[0] };
}

// the key a returned hold names to retry
export function findRetryKey(returned: unknown): string | undefined {
  const parsed = verdictSchema.safeParse(returned);

  return parsed.success && parsed.data.kind === 'hold' ? parsed.data.retry : undefined;
}

function toEvaluationVerdict(verdict: z.output<typeof verdictSchema>): EvaluationVerdict {
  return match(verdict)
    .returnType<EvaluationVerdict>()
    .with({ kind: 'hold' }, (held) => ({
      kind: 'hold',
      reason: held.reason,
      key: held.retry ?? null,
    }))
    .with({ kind: 'end' }, (ended) =>
      ended.value === undefined
        ? { kind: 'end', reason: ended.reason }
        : { kind: 'end', reason: ended.reason, value: ended.value },
    )
    .exhaustive();
}
