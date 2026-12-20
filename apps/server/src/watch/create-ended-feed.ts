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
  let changed = Promise.withResolvers<void>();
  const closed = Promise.withResolvers<void>();

  const wake = (): void => {
    const woken = changed;

    changed = Promise.withResolvers<void>();

    woken.resolve();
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
      const head = await store.withTransaction((transaction) => transaction.readFactsHead());

      return streamEndings({
        signal,
        start: since ?? head,
        readEndings,
        takeWake: () => changed.promise,
        closed: closed.promise,
        isClosed: () => state.isClosed,
      });
    },

    close: () => {
      state.isClosed = true;

      closed.resolve();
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

  // the promise the next wake settles
  readonly takeWake: () => Promise<void>;
  readonly closed: Promise<void>;
  readonly isClosed: () => boolean;
}

async function* streamEndings(stream: Stream): AsyncGenerator<EndedChange, void, undefined> {
  const aborted = Promise.withResolvers<void>();

  const onAbort = (): void => {
    aborted.resolve();
  };

  stream.signal.addEventListener('abort', onAbort);

  try {
    let through = stream.start;

    while (!stream.isClosed() && !stream.signal.aborted) {
      // taken before the read, so a wake during the read is not lost
      const waiting = stream.takeWake();

      const read = await stream.readEndings(through);

      through = read.through;
      yield* read.endings;

      if (!read.isFull) {
        await Promise.race([waiting, aborted.promise, stream.closed]);
      }
    }
  } finally {
    stream.signal.removeEventListener('abort', onAbort);
  }
}
