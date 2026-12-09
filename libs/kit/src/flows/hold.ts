import type { Verdict } from '../types.ts';

export function hold(reason: string): Verdict {
  return { kind: 'hold', reason };
}
