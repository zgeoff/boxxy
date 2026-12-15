import { match } from 'ts-pattern';
import type { WatchEvent } from '../types.ts';

// One line for a person, such as `waiting  memo-1  approve  (report approval/1)`.
export function formatWatchEvent(event: WatchEvent): string {
  return match(event)
    .with({ kind: 'waiting' }, (waiting) => {
      const report = waiting.report === null ? [] : [`(report ${waiting.report.key})`];

      return ['waiting', waiting.item, waiting.message, ...report].join('  ');
    })
    .with({ kind: 'stopped' }, (stopped) => ['stopped', stopped.item, stopped.message].join('  '))
    .exhaustive();
}
