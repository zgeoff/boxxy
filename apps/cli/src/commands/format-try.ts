import { match } from 'ts-pattern';
import type { TryGot } from '../types.ts';
import { formatVerdict } from './format-verdict.ts';

export function formatTry(got: TryGot): string {
  const item = got.filed.from ?? got.filed.item;

  const comparisons = new Map(got.compared.map((entry) => [entry.key, entry]));

  const sections = got.settled.map((run) => formatRun(item, run, comparisons.get(run.key)));
  const verdict = got.state.verdict;
  const reason = verdict?.['reason'];
  const ended = verdict?.kind === 'end';
  const repeatsOutcome = ended && got.settled.some((run) => run.outcome === reason);

  if (got.state.live || !repeatsOutcome) {
    const status =
      got.state.live || ended
        ? formatVerdict(verdict)
        : `closed · last verdict · ${formatVerdict(verdict)}`;

    sections.unshift(`${got.filed.item} · ${status}`);
  }

  if (got.settled.length === 0) {
    sections.push('  No settled runs.');
  }

  return sections.join('\n\n');
}

type Run = TryGot['settled'][number];

type Comparison = TryGot['compared'][number];

function formatRun(item: string, run: Run, comparison: Comparison | undefined): string {
  const past = comparison?.past;
  const current = formatColumn(run, 'Try');
  const original = past === undefined ? [] : formatColumn(past, 'Original');
  const tokens = formatTokens(run.usage);
  const pastTokens = past === undefined ? null : formatTokens(past.usage);

  if (tokens !== null || pastTokens !== null) {
    current.push(tokens ?? 'unknown');

    if (past !== undefined) {
      original.push(pastTokens ?? 'unknown');
    }
  }

  const width = original.reduce((size, cell) => Math.max(size, cell.length), 0);
  const labels = ['', 'Outcome', 'Duration', 'Tokens'];

  const rows = current.map((value, index) => {
    const previous = original[index];
    const prefix = previous === undefined ? '' : `${previous.padEnd(width)}    `;

    return `  ${(labels[index] ?? '').padEnd(11)}${prefix}${value}`;
  });

  const lines = [`${item} · ${run.key}`, '', ...rows];

  if (comparison !== undefined) {
    const changes = comparison.valueDiff.map((path) => (path === '' ? '(whole value)' : path));

    lines.push('', `  Changed    ${changes.join(', ') || 'none'}`);
  }

  return lines.join('\n');
}

function formatColumn(run: Comparison['past'], title: string): string[] {
  const seconds = Math.round(run.minutes * 60);
  const duration = seconds === 0 && run.minutes > 0 ? '<1s' : `${seconds}s`;

  return [title, run.outcome, duration];
}

function formatTokens(usage: Run['usage']): string | null {
  return match(usage)
    .with({ kind: 'unavailable' }, () => null)
    .with({ kind: 'reported' }, (reported) =>
      reported.models
        .reduce((sum, model) => sum + model.inputTokens + model.outputTokens, 0)
        .toString(),
    )
    .exhaustive();
}
