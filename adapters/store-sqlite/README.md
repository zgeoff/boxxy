**store-sqlite** keeps boxxy's store in one SQLite file: the stored evaluations, the wanted runs,
the attempts and the seats.

```ts
import { createSQLiteStore, openStoreDatabase } from '@boxxy/store-sqlite';

const store = createSQLiteStore(await openStoreDatabase('/var/lib/boxxy/store.db'));
```

Read [dispatch](../../docs/architecture/dispatch.md#the-store) for how the tables store their
values, and how a transaction takes the write lock.
