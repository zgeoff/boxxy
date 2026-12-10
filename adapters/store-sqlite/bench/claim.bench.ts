import { join } from 'node:path';
import { claimNext } from '@boxxy/dispatch';
import { defineLimit, definePool, defineWorker } from '@boxxy/kit';
import { defineBench } from '@zgeoff/rig/bench';
import { createTempDir } from '@zgeoff/testing/fs';
import { z } from 'zod';
import { createSQLiteStore } from '../src/create-sqlite-store.ts';
import { openStoreDatabase } from '../src/open-store-database.ts';
import { seedOpenItems } from '../src/test-utils/seed-open-items.ts';

const agent = defineWorker({ name: 'agent', settings: z.object({}) });

const policy = {
  limits: [defineLimit({ name: 'agent-sessions', max: 1000, counts: { worker: agent } })],
  pools: [definePool({ name: 'all', takes: {}, order: (run) => [run.wantedAt] })],
};

// The claim's budget in dispatch's design: one claim at 5,000 open items with 500 wanted runs.
// The 25 measured claims each take one of the 500 runs.
export default defineBench({
  name: 'claim at 5,000 open items with 500 wanted runs',
  budget: '50ms',
  setup: async () => {
    const folder = createTempDir('boxxy-test-bench', { cleanup: 'manual' });

    const sqlite = await openStoreDatabase(join(folder.path, 'store.db'));

    const store = createSQLiteStore(sqlite);

    await seedOpenItems(store, { items: 5000, wanted: 500 });

    return {
      store,
      [Symbol.asyncDispose]: () => {
        sqlite.close();
        folder.remove();

        return Promise.resolve();
      },
    };
  },
  run: async (context) => {
    await claimNext({ store: context.store, policy, now: 1 });
  },
});
