import type { Fact } from '@boxxy/model';
import { match } from 'ts-pattern';
import type { BindableFact } from './types.ts';

// The fact a reporter may be offered: a report the flow sent to it, or one of boxxy's own facts
// that a flow can bind. A try reaches no real channel, so its facts go to no reporter.
export function pickBindableFact(fact: Fact, reporter: string): BindableFact | null {
  if (fact.try) {
    return null;
  }

  return match(fact)
    .returnType<BindableFact | null>()
    .with({ type: 'report.sent' }, (sent) => (sent.reporter === reporter ? sent : null))
    .with({ type: 'item.held' }, { type: 'item.ended' }, (own) => own)
    .otherwise(() => null);
}
