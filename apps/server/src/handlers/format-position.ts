import type { Position } from '@boxxy/model';
import { match } from 'ts-pattern';

// A position as one line a person reads: "build, round 1", "ended (reviewed)", or
// "hold (attempts used up), resumes at build, round 2".
export function formatPosition(position: Position): string {
  return match(position)
    .with({ kind: 'phase' }, (phase) => `${phase.phase}, round ${phase.round}`)
    .with({ kind: 'end' }, (end) => `ended (${end.reason})`)
    .with(
      { kind: 'hold' },
      (hold) => `hold (${hold.reason}), resumes at ${hold.then}, round ${hold.round}`,
    )
    .exhaustive();
}
