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
  // tells the watch the feed's set changed
  readonly wake: () => void;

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

      if (diff.changes.length === 0) {
        return;
      }

      for (const watcher of watchers) {
        watcher.wake();
      }
    },

    createWatch: (signal) => {
      const watcher = createWatcher(
        () => awaiting,
        () => {
          watchers.delete(watcher);
          signal.removeEventListener('abort', watcher.end);
        },
      );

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

// A watch keeps the set it last handed on, never a queue of changes, so a reader that falls behind
// holds no more than two sets and gets the net change from what it last saw to the feed's set now.
function createWatcher(readAwaiting: () => readonly AwaitingItem[], onEnd: () => void): Watcher {
  let delivered = readAwaiting();

  let pending: readonly AwaitingChange[] = delivered.map((entry) => ({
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

  const readPending = (): void => {
    if (pending.length > 0) {
      return;
    }

    const diff = collectAwaitingChanges(delivered, readAwaiting());

    delivered = diff.awaiting;
    pending = diff.changes;
  };

  return {
    wake,
    take: async () => {
      for (;;) {
        if (isEnded) {
          return null;
        }

        readPending();

        const [next, ...rest] = pending;

        if (next !== undefined) {
          pending = rest;

          return next;
        }

        await changed.promise;
      }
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
