import type { DispatchStore, EvaluationWrite } from '../types.ts';

export interface WriteEvaluationInput extends EvaluationWrite {
  readonly store: DispatchStore;
}

// `changed`: the item's change count moved while the evaluation ran, so nothing is written and the
// caller evaluates the item again.
export type EvaluationWritten = 'written' | 'changed';

// One store transaction: the evaluation and the item's wanted runs, written only when the item's
// change count still matches the count the evaluation was computed at.
export function writeEvaluation(input: WriteEvaluationInput): Promise<EvaluationWritten> {
  const { store, ...write } = input;

  return store.withTransaction(async (transaction) => {
    if ((await transaction.readChanges(write.item)) !== write.changes) {
      return 'changed';
    }

    await transaction.writeEvaluation({
      ...write,
      wanted: write.evaluation.verdict.kind === 'end' ? [] : write.wanted,
    });

    return 'written';
  });
}
