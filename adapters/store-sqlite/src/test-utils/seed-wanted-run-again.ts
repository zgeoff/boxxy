import type { DispatchStore } from '@boxxy/dispatch';
import { buildMockStoredEvaluation } from '@boxxy/dispatch/test-utils/build-mock-stored-evaluation';
import { buildMockWantedRun } from '@boxxy/dispatch/test-utils/build-mock-wanted-run';
import invariant from 'tiny-invariant';

export interface WantedAgain {
  readonly item: string;

  // ms since the epoch
  readonly wantedAt: number;
}

// Evaluates an item again at its current change count, so it wants `build/1` once more, fresh.
export async function seedWantedRunAgain(store: DispatchStore, input: WantedAgain): Promise<void> {
  await store.withTransaction(async (transaction) => {
    const changes = await transaction.readChanges(input.item);

    invariant(changes !== null, `the item ${input.item} was never filed`);

    await transaction.writeEvaluation({
      item: input.item,
      changes,
      evaluation: buildMockStoredEvaluation(),
      waits: 'evaluated',
      wanted: [buildMockWantedRun({ wantedAt: input.wantedAt, sortKey: [input.wantedAt] })],
    });
  });
}
