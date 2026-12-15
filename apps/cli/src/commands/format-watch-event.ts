import { match } from 'ts-pattern';
import type { WatchEvent } from '../types.ts';

// One line for a person, such as `waiting  memo-1  approve  (report approval/1)`.
export function formatWatchEvent(event: WatchEvent): string {
  return match(event)
    .with({ kind: 'waiting' }, (waiting) => {
      const report = waiting.report === null ? [] : [`(report ${formatWord(waiting.report.key)})`];

      return ['waiting', formatWord(waiting.item), formatWord(waiting.message), ...report].join(
        '  ',
      );
    })
    .with({ kind: 'stopped' }, (stopped) =>
      ['stopped', formatWord(stopped.item), formatWord(stopped.message)].join('  '),
    )
    .exhaustive();
}

// A name the server passes on as the caller filed it can hold a line break, which would split one
// event across lines, so a name with a control character prints quoted and escaped.
function formatWord(text: string): string {
  return /\p{Cc}/u.test(text) ? JSON.stringify(text) : text;
}
