import type { BoxxyClient } from '../types.ts';

export type TryGot = Awaited<ReturnType<BoxxyClient['try']['get']>>;

// The try as JSON lines: the `filed` line, then each settled key's `settled` line, followed by its
// `compared` line when the past item settled the key too, then the `state` line.
export function formatTryLines(got: TryGot): string {
  const lines = [
    { kind: 'filed', ...got.filed },
    ...got.settled.flatMap((settled) => {
      const compared = got.compared.find((entry) => entry.key === settled.key);

      return [
        {
          kind: 'settled',
          key: settled.key,
          outcome: settled.outcome,
          usage: settled.usage,
          minutes: settled.minutes,
        },
        ...(compared === undefined ? [] : [{ kind: 'compared', ...compared }]),
      ];
    }),
    { kind: 'state', ...got.state },
  ];

  return lines.map((line) => JSON.stringify(line)).join('\n');
}
