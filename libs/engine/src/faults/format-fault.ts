import { match } from 'ts-pattern';
import type { FlowFault } from '../types.ts';

// one line that says what went wrong, as `the route passed the 100 ms limit`
export function formatFault(fault: FlowFault): string {
  return match(fault)
    .returnType<string>()
    .with({ kind: 'threw' }, (threw) =>
      threw.message.trim() === '' ? 'the code threw with no message' : threw.message,
    )
    .with({ kind: 'timed-out' }, (timedOut) => {
      const request = match(timedOut.request)
        .with('evaluate', () => 'the flow replay')
        .with('route', () => 'the route')
        .with('order', () => 'the placement')
        .with('fire', () => 'the source')
        .with(null, () => 'an evaluator request')
        .exhaustive();

      return `${request} passed the ${timedOut.limitMs} ms limit`;
    })
    .with(
      { kind: 'foreign-await' },
      () => 'the flow waits on a promise that no run, filing or message settles',
    )
    .with(
      { kind: 'key-reused' },
      (reused) =>
        `the key ${reused.key} names ${reused.held}, and the flow asked it for ${reused.asked}`,
    )
    .with(
      { kind: 'input-refused' },
      (refused) =>
        `the input of step ${refused.step} under ${refused.key} was refused: ${refused.issues.join('; ')}`,
    )
    .with(
      { kind: 'report-refused' },
      (refused) =>
        `the report ${refused.report} under ${refused.key} was refused: ${refused.issues.join('; ')}`,
    )
    .with(
      { kind: 'fields-refused' },
      (refused) => `the item's fields were refused: ${refused.issues.join('; ')}`,
    )
    .with(
      { kind: 'continues-unknown' },
      (unknown) =>
        `the run ${unknown.key} continues ${unknown.continues}, an unknown run of its step`,
    )
    .with(
      { kind: 'cannot-continue' },
      (cannot) => `the run ${cannot.key} continues a session, which recipe ${cannot.recipe} can't`,
    )
    .with(
      { kind: 'unknown-item-type' },
      (unknown) =>
        `the filing ${unknown.key} names the item type ${unknown.filedType}, which the version lacks`,
    )
    .with(
      { kind: 'filing-refused' },
      (refused) => `the filing ${refused.key} was refused: ${refused.issues.join('; ')}`,
    )
    .with(
      { kind: 'retry-without-result' },
      (retry) => `the hold names ${retry.key} to retry, a run that holds no result`,
    )
    .with(
      { kind: 'payload-refused' },
      (refused) => `the source ${refused.source} refuses the payload: ${refused.issues.join('; ')}`,
    )
    .with({ kind: 'evaluator-lost' }, (lost) => `the evaluator was lost: ${lost.message}`)
    .with(
      { kind: 'stuck' },
      (stuck) => `every run settled and the flow did nothing more, after ${stuck.path.join(', ')}`,
    )
    .exhaustive();
}
