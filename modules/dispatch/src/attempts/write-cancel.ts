import type { DispatchStore } from '../types.ts';

export interface CancelInput {
  readonly store: DispatchStore;
  readonly item: string;
  readonly key: string;

  // the step the key runs
  readonly step: string;
}

// One store transaction: the `cancel` entry, and the removal of the key's wanted run. An attempt
// going under the key is stopped by its next tick, and settles as `cancelled`.
export function writeCancel(input: CancelInput): Promise<void> {
  return input.store.withTransaction(async (transaction) => {
    await transaction.writeHistoryEntry({
      kind: 'cancel',
      item: input.item,
      key: input.key,
      step: input.step,
    });

    await transaction.removeWantedRun(input.item, input.key);
  });
}
