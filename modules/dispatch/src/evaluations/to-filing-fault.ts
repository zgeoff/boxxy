import type { FlowFault } from '@boxxy/engine';
import { match } from 'ts-pattern';

// A route that ran out of time keeps its own fault, so refresh evaluates the item again. Any other
// fault of the route refuses the filing.
export function toFilingFault(key: string, fault: FlowFault): FlowFault {
  return match(fault)
    .returnType<FlowFault>()
    .with({ kind: 'timed-out' }, (timedOut) => timedOut)
    .with({ kind: 'fields-refused' }, (refused) => ({
      kind: 'filing-refused',
      key,
      issues: refused.issues,
    }))
    .with({ kind: 'threw' }, { kind: 'evaluator-lost' }, (failed) => ({
      kind: 'filing-refused',
      key,
      issues: [failed.message],
    }))
    .with(
      { kind: 'foreign-await' },
      { kind: 'key-reused' },
      { kind: 'input-refused' },
      { kind: 'report-refused' },
      { kind: 'continues-unknown' },
      { kind: 'cannot-continue' },
      { kind: 'unknown-item-type' },
      { kind: 'filing-refused' },
      { kind: 'retry-without-result' },
      { kind: 'payload-refused' },
      { kind: 'stuck' },
      (other) => ({ kind: 'filing-refused', key, issues: [other.kind] }),
    )
    .exhaustive();
}
