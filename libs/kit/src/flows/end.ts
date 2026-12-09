import type { Verdict } from '../types.ts';

// `value`, such as a pull request and a note, reaches the `item.ended` fact and the flow that filed
// the item, which reads it from the filing's result
export function end(reason: string, value?: unknown): Verdict {
  return value === undefined ? { kind: 'end', reason } : { kind: 'end', reason, value };
}
