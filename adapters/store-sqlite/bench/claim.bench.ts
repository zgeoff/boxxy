import { join } from 'node:path';
import { claimNext } from '@boxxy/dispatch';
import { defineLimit, definePool, defineWorker } from '@boxxy/kit';
import { defineBench } from '@zgeoff/rig/bench';
import { createTempDir } from '@zgeoff/testing/fs';
import invariant from 'tiny-invariant';
import { z } from 'zod';
import { createSQLiteStore } from '../src/create-sqlite-store.ts';
import { openStoreDatabase } from '../src/open-store-database.ts';
import { seedOpenItems } from '../src/test-utils/seed-open-items.ts';
import { seedWantedRunAgain } from '../src/test-utils/seed-wanted-run-again.ts';

const agent = defineWorker({ name: 'agent', settings: z.object({}) });

const policy = {
  limits: [defineLimit({ name: 'agent-sessions', max: 1000, counts: { worker: agent } })],
  pools: [definePool({ name: 'all', takes: {}, order: (run) => [run.wantedAt] })],
};

// The claim's budget in dispatch's design: a p99 under 50 ms at 5,000 open items with 500 wanted
// runs. rig judges only the median, so the bench times each claim itself and fails on the p99 when
// it disposes. Each run puts the claimed item's run back, so every claim sees 500 wanted runs.
const budgetMs = 50;

export default defineBench({
  name: 'claim at 5,000 open items with 500 wanted runs',
  budget: `${budgetMs}ms`,
  setup: async () => {
    const folder = createTempDir('boxxy-test-bench', { cleanup: 'manual' });

    const sqlite = await openStoreDatabase(join(folder.path, 'store.db'));

    const store = createSQLiteStore(sqlite);
    const claimTimesMs: number[] = [];

    await seedOpenItems(store, { items: 5000, wanted: 500 });

    return {
      store,
      claimTimesMs,
      [Symbol.asyncDispose]: () => {
        sqlite.close();
        folder.remove();

        const p99Ms = pickP99(claimTimesMs);

        invariant(
          p99Ms <= budgetMs,
          `the claim's p99 is ${p99Ms.toFixed(2)}ms, over ${budgetMs}ms`,
        );

        return Promise.resolve();
      },
    };
  },
  run: async (context) => {
    const startedAtMs = performance.now();

    const claimed = await claimNext({ store: context.store, policy, now: 1 });

    context.claimTimesMs.push(performance.now() - startedAtMs);

    invariant(claimed.kind === 'claimed', 'the claim found no run to take');

    await seedWantedRunAgain(context.store, {
      item: claimed.item,
      wantedAt: Math.round(startedAtMs),
    });
  },
});

// the nearest-rank p99, which is the slowest claim when fewer than 100 ran
function pickP99(timesMs: readonly number[]): number {
  const sorted = timesMs.toSorted((left, right) => left - right);

  return sorted[Math.ceil(sorted.length * 0.99) - 1] ?? 0;
}
