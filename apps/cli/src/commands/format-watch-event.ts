import { match } from 'ts-pattern';
import type { WatchEvent } from '../types.ts';

// One line for a person, such as `waiting  memo-1  approve  (report approval/1)` or `ended  memo-1  memo  merged  (sequence 120)`.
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
    .with({ kind: 'ended' }, (ended) =>
      [
        'ended',
        formatWord(ended.item),
        formatWord(ended.type),
        formatWord(ended.reason),
        `(sequence ${ended.sequence})`,
      ].join('  '),
    )
    .exhaustive();
}

// A name the server passes on as the caller filed it can hold a line break, which would split one
// event across lines, so a name with a control character or a line separator prints quoted and
// escaped. JSON escapes only the controls below U+0020, so the rest get their own escape.
function formatWord(text: string): string {
  if (!/[\p{Cc}\p{Zl}\p{Zp}]/u.test(text)) {
    return text;
  }

  return JSON.stringify(text).replaceAll(
    /[\p{Cc}\p{Zl}\p{Zp}]/gu,
    (character) => `\\u${character.codePointAt(0)?.toString(16).padStart(4, '0')}`,
  );
}
