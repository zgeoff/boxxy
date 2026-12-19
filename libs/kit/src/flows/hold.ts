import type { Verdict } from '../types.ts';

interface HoldOptions {
  // the key a person may retry once they fix the cause
  readonly retry: string;
}

export function hold(reason: string, options?: HoldOptions): Verdict {
  return options === undefined
    ? { kind: 'hold', reason }
    : { kind: 'hold', reason, retry: options.retry };
}
