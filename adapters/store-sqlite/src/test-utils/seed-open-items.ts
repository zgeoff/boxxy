import type { DispatchStore, WantedRun } from '@boxxy/dispatch';
import { buildMockStoredEvaluation } from '@boxxy/dispatch/test-utils/build-mock-stored-evaluation';
import { buildMockWantedRun } from '@boxxy/dispatch/test-utils/build-mock-wanted-run';

export interface OpenItems {
  readonly items: number;

  // how many of the items want one run each, all in the pool `all`
  readonly wanted: number;
}

// Files and evaluates `bx-0` to `bx-<items - 1>` in one transaction. The first `wanted` items each
// want `build/1`, with sort keys that interleave two urgency levels.
export async function seedOpenItems(store: DispatchStore, input: OpenItems): Promise<void> {
  await store.withTransaction(async (transaction) => {
    for (let index = 0; index < input.items; index += 1) {
      const item = `bx-${index}`;
      const wanted: WantedRun[] = [];

      if (index < input.wanted) {
        wanted.push(buildMockWantedRun({ wantedAt: index, sortKey: [index % 2, index] }));
      }

      await transaction.addChange(item);

      await transaction.writeEvaluation({
        item,
        changes: 1,
        evaluation: buildMockStoredEvaluation(),
        waits: 'evaluated',
        wanted,
      });
    }
  });
}
