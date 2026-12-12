**store-sqlite** stores boxxy's evaluations, wanted runs, attempts, seats, item histories and pool
back-offs in one SQLite file.

```ts
import { createSQLiteStore, openStoreDatabase } from '@boxxy/store-sqlite';

const store = createSQLiteStore(await openStoreDatabase('/var/lib/boxxy/store.db'));
```

Read [the work store](../../docs/architecture/overview.md#stores) for what SQLite holds and
[scheduling](../../docs/architecture/work/scheduling.md#seats) for why boxxy takes the write lock
when it claims a run.
