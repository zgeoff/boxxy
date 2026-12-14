import type { TryGot } from '../types.ts';
import { formatVerdict } from './format-verdict.ts';

export function formatTry(got: TryGot): string {
  const item = got.filed.from ?? got.filed.item;

  const comparisons = new Map(got.compared.map((entry) => [entry.key, entry]));

  const sections = got.settled.map((run) => formatRun(item, run, comparisons.get(run.key)));

  if (sections.length === 0 || got.state.live) {
    sections.unshift(`${got.filed.item} · ${formatVerdict(got.state.verdict)}`);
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
  const showTokens = run.usage.kind === 'reported' || past?.usage.kind === 'reported';
  const current = formatColumn(run, 'Try', showTokens);
  const original = past === undefined ? [] : formatColumn(past, 'Original', showTokens);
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

function formatColumn(run: Comparison['past'], title: string, showTokens: boolean): string[] {
  const seconds = Math.round(run.minutes * 60);
  const duration = seconds === 0 && run.minutes > 0 ? '<1s' : `${seconds}s`;
  const cells = [title, run.outcome, duration];

  if (showTokens) {
    const tokens =
      run.usage.kind === 'reported'
        ? run.usage.models
            .reduce((sum, model) => sum + model.inputTokens + model.outputTokens, 0)
            .toString()
        : 'unknown';

    cells.push(tokens);
  }

  return cells;
}
