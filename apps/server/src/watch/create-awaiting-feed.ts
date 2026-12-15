import { collectAwaitingChanges } from '@boxxy/dispatch';
import type { AwaitingChange, AwaitingItem, DispatchStore } from '@boxxy/dispatch';

export interface AwaitingFeed {
  // Reads the store's awaiting set, and hands each open watch what changed since the last read.
  // Dispatch calls it at the end of each pass, so a watch sees a change up to one pass late.
  readonly runRead: () => Promise<void>;

  // Starts a watch: a `waiting` change for each pair the last read held, then each change a later
  // read finds. It ends when the signal aborts or the feed closes.
  readonly createWatch: (signal: AbortSignal) => AsyncGenerator<AwaitingChange, void, undefined>;

  // Ends every open watch, and each watch that starts after.
  readonly close: () => void;
}

interface Watcher {
  readonly push: (changes: readonly AwaitingChange[]) => void;

  // the next change, once there is one; null once the watch ends
  readonly take: () => Promise<AwaitingChange | null>;
  readonly end: () => void;
}

// The awaiting set as the last read left it, and the watches it hands each change to. It reads the
// store before it returns, so a watch that starts before the first pass still gets each wait the
// store held, and a `stopped` for each one that pass finds gone.
export async function createAwaitingFeed(store: DispatchStore): Promise<AwaitingFeed> {
  const readAwaiting = () =>
    store.withTransaction((transaction) => transaction.readAwaitingItems());

  let awaiting = await readAwaiting();

  let isClosed = false;

  const watchers = new Set<Watcher>();

  return {
    runRead: async () => {
      const read = await readAwaiting();

      const diff = collectAwaitingChanges(awaiting, read);

      awaiting = diff.awaiting;

      for (const watcher of watchers) {
        watcher.push(diff.changes);
      }
    },

    // The snapshot and the subscription happen in one synchronous step, so no read falls between
    // them.
    createWatch: (signal) => {
      const watcher = createWatcher(awaiting, () => {
        watchers.delete(watcher);
        signal.removeEventListener('abort', watcher.end);
      });

      if (isClosed || signal.aborted) {
        watcher.end();
      } else {
        watchers.add(watcher);
        signal.addEventListener('abort', watcher.end);
      }

      return streamChanges(watcher);
    },

    close: () => {
      isClosed = true;

      for (const watcher of watchers) {
        watcher.end();
      }
    },
  };
}

function createWatcher(awaiting: readonly AwaitingItem[], onEnd: () => void): Watcher {
  const queue: AwaitingChange[] = awaiting.map((entry) => ({
    kind: 'waiting',
    item: entry.item,
    message: entry.message,
    report: entry.report,
  }));

  let isEnded = false;
  let changed = Promise.withResolvers<void>();

  const wake = (): void => {
    const woken = changed;

    changed = Promise.withResolvers<void>();

    woken.resolve();
  };

  return {
    push: (changes) => {
      if (changes.length === 0) {
        return;
      }

      queue.push(...changes);

      wake();
    },
    take: async () => {
      if (queue.length === 0 && !isEnded) {
        await changed.promise;
      }

      return isEnded ? null : (queue.shift() ?? null);
    },
    end: () => {
      if (isEnded) {
        return;
      }

      isEnded = true;

      onEnd();
      wake();
    },
  };
}

async function* streamChanges(watcher: Watcher): AsyncGenerator<AwaitingChange, void, undefined> {
  try {
    for (let change = await watcher.take(); change !== null; change = await watcher.take()) {
      yield change;
    }
  } finally {
    watcher.end();
  }
}
