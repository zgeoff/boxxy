import { evaluate } from './evaluate.ts';
import type { Drain, EvaluationVerdict, Flow, FlowFault, HistoryEntry, Item } from './types.ts';

export interface ExploreInput {
  readonly flow: Flow;
  readonly item: Item;
  readonly attempts: number;
  // each step's possible results, as the kit's examples would give them
  readonly outcomes: Readonly<
    Record<string, readonly { readonly outcome: string; readonly value: unknown }[]>
  >;
  // each message's possible values
  readonly messages: Readonly<Record<string, readonly unknown[]>>;
  readonly budget: number; // the most evaluations in one exploration
  readonly drain: Drain;
}

export interface ExploredPath {
  readonly runs: readonly string[];
  readonly verdict: EvaluationVerdict;
}

export interface Exploration {
  readonly paths: readonly ExploredPath[];
  readonly faults: readonly {
    readonly path: readonly string[];
    readonly fault: FlowFault | { kind: 'stuck' };
  }[];
  readonly evaluations: number;
  readonly stoppedAtBudget: boolean;
}

type Node = { readonly history: readonly HistoryEntry[]; readonly runs: readonly string[] };

// Drives the flow down every branch: evaluate, then for each thing the flow waits on, append each
// result it could get and evaluate again from the top.
export async function explore(input: ExploreInput): Promise<Exploration> {
  const paths: ExploredPath[] = [];
  const faults: Exploration['faults'][number][] = [];
  const stack: Node[] = [{ history: [], runs: [] }];
  let evaluations = 0;

  while (stack.length > 0) {
    if (evaluations >= input.budget) {
      return { paths, faults, evaluations, stoppedAtBudget: true };
    }
    const node = stack.pop()!;
    const evaluation = await evaluate({
      flow: input.flow,
      item: input.item,
      history: node.history,
      going: [],
      attempts: input.attempts,
      drain: input.drain,
    });
    evaluations += 1;

    for (const fault of evaluation.faults) {
      faults.push({ path: node.runs, fault });
    }
    if (evaluation.verdict.kind !== 'waiting') {
      paths.push({ runs: node.runs, verdict: evaluation.verdict });
      continue;
    }

    // what the refresh loop would write before the next evaluation: reports and cancels
    let history = [...node.history];
    const append = (entry: DistributiveOmit<HistoryEntry, 'sequence'>): HistoryEntry[] => [
      ...history,
      { ...entry, sequence: history.length + 1 } as HistoryEntry,
    ];
    let runs = node.runs;
    for (const intent of evaluation.intents) {
      if (intent.kind === 'report') {
        history = append({ kind: 'report', key: intent.key, report: intent.report });
      }
      if (intent.kind === 'cancel') {
        const step = evaluation.intents.find(
          (other) => other.kind === 'start' && other.key === intent.key,
        );
        history = append({
          kind: 'cancel',
          key: intent.key,
          step: step?.kind === 'start' ? step.step : 'unknown',
        });
        runs = [...runs, `${intent.key}=cancelled`];
      }
    }

    const children: Node[] = [];
    for (const intent of evaluation.intents) {
      if (intent.kind === 'start' && intent.state === 'wanted') {
        for (const result of input.outcomes[intent.step] ?? []) {
          children.push({
            history: append({
              kind: 'attempt',
              key: intent.key,
              step: intent.step,
              input: intent.input,
              settled: 'done',
              ...result,
            }),
            runs: [...runs, `${intent.key}=${result.outcome}`],
          });
        }
        children.push({
          history: append({
            kind: 'attempt',
            key: intent.key,
            step: intent.step,
            input: intent.input,
            settled: 'failed',
            outcome: null,
            value: null,
          }),
          runs: [...runs, `${intent.key}=failed`],
        });
      }
      if (intent.kind === 'file') {
        children.push({
          history: append({
            kind: 'filed-item-ended',
            key: intent.key,
            reason: 'ended',
            value: null,
          }),
          runs: [...runs, `${intent.key}=ended`],
        });
      }
    }
    for (const name of evaluation.awaits) {
      for (const value of input.messages[name] ?? []) {
        children.push({
          history: append({ kind: 'message', name, value }),
          runs: [...runs, `${name}=${JSON.stringify(value)}`],
        });
      }
    }

    if (children.length === 0) {
      faults.push({ path: runs, fault: { kind: 'stuck' } });
    }
    stack.push(...children.reverse());
  }

  return { paths, faults, evaluations, stoppedAtBudget: false };
}

type DistributiveOmit<T, K extends PropertyKey> = T extends unknown ? Omit<T, K> : never;
