import { match } from 'ts-pattern';
import type { BoxxyClient } from '../types.ts';
import { formatOneLine } from './format-one-line.ts';
import { formatVerdict } from './format-verdict.ts';

type Why = Awaited<ReturnType<BoxxyClient['item']['why']>>;

export function formatWhy(why: Why): string {
  const heading = `${why.flow} · ${formatVerdict(why.verdict)}`;
  const width = why.wanted.reduce((size, run) => Math.max(size, run.key.length), 0);
  const lines = why.wanted.map((run) => `  ${run.key.padEnd(width)}   ${formatRun(run)}`);

  for (const awaited of why.awaits) {
    lines.push(
      `  Waiting for message ${formatOneLine(awaited.message)} · ${formatReport(awaited.report)}`,
    );
  }

  for (const fault of why.faults) {
    lines.push(`  Fault · ${formatOneLine(fault.kind)} · ${formatOneLine(fault.message)}`);
  }

  return lines.length === 0 ? heading : [heading, '', ...lines].join('\n');
}

function formatRun(run: Why['wanted'][number]): string {
  const state = formatState(run);

  if (run.returned === null) {
    return state;
  }

  const detail = run.returnedDetail === null ? '' : `: ${formatOneLine(run.returnedDetail)}`;

  return `${state} · last returned ${run.returned}${detail}`;
}

function formatState(run: Why['wanted'][number]): string {
  return match(run.state)
    .with('going', () => 'running')
    .with('used-up', () => 'held · boxxy run retry')
    .with('wanted', () => {
      const queue = run.pool === null ? 'no matching pool' : 'queued';
      const ahead = run.ahead === null ? [] : [`${run.ahead} ahead`];
      const limits = run.limits.map((limit) => `${limit.name} ${limit.held}/${limit.max}`);
      const pause = run.pausedUntil === null ? [] : [`pool paused until ${run.pausedUntil}`];

      return [queue, ...ahead, ...limits, ...pause].join(' · ');
    })
    .exhaustive();
}

function formatReport(report: Why['awaits'][number]['report']): string {
  return report === null
    ? 'no report'
    : formatOneLine(`${report.name}: ${JSON.stringify(report.value)}`);
}
