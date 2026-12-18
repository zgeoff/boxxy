import { match } from 'ts-pattern';
import type { BoxxyClient } from '../types.ts';
import { formatOneLine } from './format-one-line.ts';
import { formatVerdict } from './format-verdict.ts';

type Why = Awaited<ReturnType<BoxxyClient['item']['why']>>;

export function formatWhy(why: Why): string {
  const heading = `${why.flow} · ${formatVerdict(why.verdict)}`;
  const width = why.wanted.reduce((size, run) => Math.max(size, run.key.length), 0);
  const lines = why.wanted.map((run) => `  ${run.key.padEnd(width)}   ${formatRun(run)}`);

  if (why.awaits.length > 0) {
    lines.push(`  Waiting for messages · ${why.awaits.join(', ')}`);
  }

  const retryKey = why.verdict?.kind === 'hold' ? why.verdict['key'] : null;

  if (typeof retryKey === 'string' && !why.wanted.some((run) => run.key === retryKey)) {
    lines.push(`  Retry · ${formatOneLine(retryKey)} · boxxy run retry`);
  }

  for (const fault of why.faults) {
    lines.push(`  Fault · ${formatOneLine(fault.kind)} · ${formatOneLine(fault.message)}`);
  }

  return lines.length === 0 ? heading : [heading, '', ...lines].join('\n');
}

function formatRun(run: Why['wanted'][number]): string {
  return match(run.state)
    .with('going', () => 'running')
    .with('used-up', () => 'out of attempts')
    .with('wanted', () => {
      const queue = run.pool === null ? 'no matching pool' : 'queued';
      const ahead = run.ahead === null ? [] : [`${run.ahead} ahead`];
      const limits = run.limits.map((limit) => `${limit.name} ${limit.held}/${limit.max}`);

      return [queue, ...ahead, ...limits].join(' · ');
    })
    .exhaustive();
}
