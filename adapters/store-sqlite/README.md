**store-sqlite** keeps boxxy's store in one SQLite file: the stored evaluations, the wanted runs,
the attempts, the seats, each item's history and the pools' back-offs.

```ts
import { createSQLiteStore, openStoreDatabase } from '@boxxy/store-sqlite';

const store = createSQLiteStore(await openStoreDatabase('/var/lib/boxxy/store.db'));
```

Read [the work store](../../docs/architecture/overview.md#stores) for what SQLite holds and
[scheduling](../../docs/architecture/work/scheduling.md#seats) for why a claim takes the write lock.
