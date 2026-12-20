import type { DispatchStore } from '@boxxy/dispatch';

// An item that ended, with the record sequence of its end.
export interface EndedChange {
  readonly kind: 'ended';
  readonly item: string;
  readonly type: string;
  readonly reason: string;
  readonly sequence: number;
}

export interface EndedFeed {
  // Tells each open watch to read the endings the record gained. The server runs it on an interval.
  readonly runRead: () => Promise<void>;

  // Starts a watch. With `since`, it first yields each ending past that sequence, in order; without,
  // only the endings the record gains after the call. It ends when the signal aborts or the feed
  // closes. The call settles once the watch holds its place, so no later ending is missed.
  readonly createWatch: (
    signal: AbortSignal,
    since: number | null,
  ) => Promise<AsyncGenerator<EndedChange, void, undefined>>;

  // Ends every open watch, and each watch that starts after.
  readonly close: () => void;
}

// how many facts a watch reads at once
const readLimit = 200;

// A watch keeps one number, the sequence it has read through, and reads the record from there each
// time the feed wakes it. A try item's ending is never delivered, as with every other delivery.
export function createEndedFeed(store: DispatchStore): EndedFeed {
  const state = { isClosed: false };

  const listeners = new Set<() => void>();

  const wake = (): void => {
    for (const listener of listeners) {
      listener();
    }
  };

  const readEndings = (after: number) =>
    store.withTransaction(async (transaction) => {
      const facts = await transaction.readFacts({ after, through: null, limit: readLimit });

      const endings: EndedChange[] = [];

      for (const fact of facts) {
        if (fact.type !== 'item.ended' || fact.try || fact.item === null) {
          continue;
        }

        const item = await transaction.readItem(fact.item);

        if (item !== null) {
          endings.push({
            kind: 'ended',
            item: item.key,
            type: item.type,
            reason: fact.reason,
            sequence: fact.sequence,
          });
        }
      }

      return {
        endings,
        through: facts.at(-1)?.sequence ?? after,
        isFull: facts.length >= readLimit,
      };
    });

  return {
    runRead: () => {
      wake();

      return Promise.resolve();
    },

    createWatch: async (signal, since) => {
      // a watch that resumes from a sequence never reads the head of the record
      const readStart = (): Promise<number> => {
        if (since !== null) {
          return Promise.resolve(since);
        }

        return store.withTransaction((transaction) => transaction.readFactsHead());
      };

      const start = await readStart();

      return streamEndings({
        signal,
        start,
        readEndings,
        subscribe: (listener) => {
          listeners.add(listener);

          return () => {
            listeners.delete(listener);
          };
        },
        isClosed: () => state.isClosed,
      });
    },

    close: () => {
      state.isClosed = true;

      wake();
    },
  };
}

interface Read {
  readonly endings: readonly EndedChange[];
  readonly through: number;

  // true when the read stopped at its limit, so more may wait
  readonly isFull: boolean;
}

interface Stream {
  readonly signal: AbortSignal;

  // the sequence the watch has read through
  readonly start: number;
  readonly readEndings: (after: number) => Promise<Read>;

  // Calls the listener on each wake and on close, until the returned function removes it.
  readonly subscribe: (listener: () => void) => () => void;
  readonly isClosed: () => boolean;
}

async function* streamEndings(stream: Stream): AsyncGenerator<EndedChange, void, undefined> {
  const isOver = (): boolean => stream.isClosed() || stream.signal.aborted;
  let current = Promise.withResolvers<void>();

  const onAbort = (): void => {
    current.resolve();
  };

  stream.signal.addEventListener('abort', onAbort);

  try {
    let through = stream.start;

    while (!isOver()) {
      // subscribed before the read, so a wake during the read is not lost; each wait takes its own
      // promise and drops its subscription, so a long idle watch holds nothing that grows
      current = Promise.withResolvers<void>();

      const unsubscribe = stream.subscribe(current.resolve);

      try {
        const read = await stream.readEndings(through);

        through = read.through;
        yield* takeWhileOpen(read.endings, isOver);

        if (!read.isFull && !isOver()) {
          await current.promise;
        }
      } finally {
        unsubscribe();
      }
    }
  } finally {
    stream.signal.removeEventListener('abort', onAbort);
  }
}

// Stops at the first ending after the watch is over, so a closed or aborted watch yields nothing
// more from a batch it has already read.
function* takeWhileOpen(
  endings: readonly EndedChange[],
  isOver: () => boolean,
): Generator<EndedChange, void, undefined> {
  for (const ending of endings) {
    if (isOver()) {
      return;
    }

    yield ending;
  }
}
