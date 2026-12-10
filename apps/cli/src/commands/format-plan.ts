import type { BoxxyClient } from '../types.ts';

type Plan = Awaited<ReturnType<BoxxyClient['deployment']['plan']>>;

// The whole plan for a person to read: the wanted runs it changes, then each other list that holds
// anything, faults included.
export function formatPlan(plan: Plan): string {
  const evaluated = `The plan of version ${plan.version} evaluated ${plan.evaluated.open} open and ${plan.evaluated.ended} ended items.`;

  const changed =
    plan.changed.length === 0
      ? ['The working tree changes no wanted runs.']
      : formatSection(
          'Wanted runs, before -> after:',
          plan.changed.map(
            (change) =>
              `${change.item}: ${formatKeys(change.wanted.before)} -> ${formatKeys(change.wanted.after)}`,
          ),
        );

  return [
    evaluated,
    ...changed,
    ...formatSection(
      'Verdicts, before -> after:',
      plan.verdicts.map(
        (verdict) =>
          `${verdict.item}: ${JSON.stringify(verdict.before)} -> ${JSON.stringify(verdict.after)}`,
      ),
    ),
    ...formatSection(
      'Runs going, or results kept, under a key the flow never reads:',
      plan.unread.map((run) => `${run.item}: ${run.key}`),
    ),
    ...formatSection(
      'Runs not yet claimed whose input differs:',
      plan.inputs.map((input) => `${input.item} ${input.key}: ${input.paths.join(', ')}`),
    ),
    ...formatSection(
      'Evaluations that threw or passed the time limit:',
      plan.faults.map((fault) => `${fault.item}: ${JSON.stringify(fault.fault)}`),
    ),
  ].join('\n');
}

function formatSection(heading: string, lines: readonly string[]): string[] {
  return lines.length === 0 ? [] : [heading, ...lines.map((line) => `  ${line}`)];
}

function formatKeys(keys: readonly string[]): string {
  return keys.length === 0 ? '(none)' : keys.join(', ');
}
