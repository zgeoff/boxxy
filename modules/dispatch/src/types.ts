import type { EvaluationVerdict, FlowFault } from '@boxxy/engine';
import type { AnyLimit, AnyPool, SortKey } from '@boxxy/kit';
import type {
  Fact,
  HistoryEntry,
  HostedAttempt,
  RanWith,
  Settled,
  Touched,
  Usage,
} from '@boxxy/model';

// the live version's limits and pools; the claim walks the pools in this order
export interface Policy {
  readonly limits: readonly AnyLimit[];
  readonly pools: readonly AnyPool[];
}

// The text fields a limit and a pool match a run on: the item's fields, the start's fields, then
// `type`, `step`, `recipe`, `worker` and `version`. A later field wins over an earlier one.
export type FieldBag = Readonly<Record<string, string>>;

// what an attempt runs with that its recipe fixes, from the item's version
export type RecipeRanWith = Omit<RanWith, 'recipe' | 'input'>;

// one wanted start of the item whose evaluation it belongs to
export interface WantedRun {
  readonly key: string;
  readonly step: string;
  readonly recipe: string;
  readonly input: unknown;
  readonly continues: string | null;
  readonly fields: FieldBag;
  readonly itemType: string;

  // true for an item on a draft
  readonly try: boolean;
  readonly ranWith: RecipeRanWith;

  // ms since the epoch: when the key was first wanted since its latest retry
  readonly wantedAt: number;

  // the first pool whose `takes` matches the bag, or null when none does
  readonly pool: string | null;

  // the pool's `order` for the run; null when the run has no pool
  readonly sortKey: SortKey | null;
}

export interface StoredWantedRun extends WantedRun {
  readonly item: string;

  // the display number the next attempt under the key takes
  readonly attempt: number;

  // the hash of the version the item's stored evaluation ran under
  readonly version: string;

  // the flow the item's stored evaluation ran
  readonly flow: string;

  // true while the item's change count has moved past its stored evaluation
  readonly stale: boolean;
}

// ms since the epoch: when the key was first wanted; a claim keeps it for the key's next run
export interface WantedTime {
  readonly key: string;
  readonly wantedAt: number;
}

export interface StoredEvaluation {
  readonly version: string;
  readonly flow: string;

  // the record sequence of the fact that caused the evaluation
  readonly trigger: number;
  readonly verdict: EvaluationVerdict;
  readonly reads: readonly string[];
  readonly awaits: readonly string[];

  // the keys the item filed under
  readonly filings: readonly string[];
  readonly faults: readonly FlowFault[];
}

export interface ClaimWrite {
  readonly run: StoredWantedRun;

  // the names of the limits the attempt takes a seat in
  readonly seats: readonly string[];

  // ms since the epoch
  readonly claimedAt: number;
}

export interface EvaluationWrite {
  readonly item: string;

  // the change count the evaluation was computed at
  readonly changes: number;
  readonly evaluation: StoredEvaluation;

  // every wanted run of the item; the write removes each stored one this list lacks
  readonly wanted: readonly WantedRun[];
}

// One store transaction. Every call inside it commits together, or none does.
export interface StoreTransaction {
  // every wanted run of every item
  readonly readWantedRuns: () => Promise<readonly StoredWantedRun[]>;

  // The first wanted time of each of the item's keys that has a wanted run or an attempt: the
  // wanted run's, or else the newest attempt's.
  readonly readWantedTimes: (item: string) => Promise<readonly WantedTime[]>;

  // the seats held, by limit name; a limit with none is left out
  readonly readSeatCounts: () => Promise<ReadonlyMap<string, number>>;

  // the item's change count, or null for an item the store has never counted
  readonly readChanges: (item: string) => Promise<number | null>;

  // Adds 1 to the item's change count, which starts at 1 for an item the store has never counted.
  readonly addChange: (item: string) => Promise<void>;

  // Writes the attempt as `starting` and the seats it holds, removes the wanted run, and adds 1 to
  // the item's change count. Returns the new attempt's id, which no other attempt ever takes.
  readonly writeClaim: (claim: ClaimWrite) => Promise<string>;

  // Stores the evaluation at the change count it was computed at, and replaces the item's wanted
  // runs. Each wanted run takes the display number after the key's newest attempt.
  readonly writeEvaluation: (write: EvaluationWrite) => Promise<void>;

  // the attempt, or null for an id no claim wrote
  readonly readAttempt: (attemptId: string) => Promise<StoredAttempt | null>;

  // every attempt that has not settled or returned, oldest claim first
  readonly readOpenAttempts: () => Promise<readonly StoredAttempt[]>;

  // Writes the attempt's new state, with what the worker recorded when the move is a start.
  readonly writeAttemptState: (write: AttemptStateWrite) => Promise<void>;

  // the usage and the last activity of the attempt's newest `going` reading
  readonly writeAttemptReading: (write: AttemptReadingWrite) => Promise<void>;

  // Writes the attempt's history entry and its end state, frees its seats, and adds 1 to the item's
  // change count.
  readonly writeSettle: (write: SettleWrite) => Promise<void>;

  // Writes the attempt as `returned` with its reason, frees its seats, and adds 1 to the item's
  // change count.
  readonly writeReturn: (write: ReturnWrite) => Promise<void>;

  // Appends the entry to the item's history, and adds 1 to the item's change count.
  readonly writeHistoryEntry: (write: HistoryWrite) => Promise<void>;

  // oldest first
  readonly readHistory: (item: string) => Promise<readonly HistoryEntry[]>;

  // The item's history up to the first claim under the key: the entries written before that claim.
  // Null when no attempt was ever claimed under the key.
  readonly readHistoryAtClaim: (
    item: string,
    key: string,
  ) => Promise<readonly HistoryEntry[] | null>;

  // Each key's count of returned attempts claimed since its latest `retry` entry. A key with none is
  // left out.
  readonly readReturnCounts: (item: string) => Promise<Readonly<Record<string, number>>>;

  readonly removeWantedRun: (item: string, key: string) => Promise<void>;

  // Appends the fact to the outbox with the next sequence, which rises by one per fact with no gap.
  readonly writeFact: (write: FactWrite) => Promise<void>;

  // the facts after `after` and up to `through`, oldest first, at most `limit` of them
  readonly readFacts: (read: FactsRead) => Promise<readonly Fact[]>;

  // null for a reader with no stored cursor
  readonly readCursor: (reader: OutboxReader) => Promise<OutboxCursor | null>;
  readonly writeCursor: (reader: OutboxReader, cursor: OutboxCursor) => Promise<void>;

  // every pool's back-off; a pool with none is left out
  readonly readPoolBackoffs: () => Promise<ReadonlyMap<string, PoolBackoff>>;
  readonly writePoolBackoff: (pool: string, backoff: PoolBackoff) => Promise<void>;
  readonly removePoolBackoff: (pool: string) => Promise<void>;
}

// `starting`: the claim wrote the attempt, and the worker has not answered the start
export type AttemptState =
  | 'starting'

  // the start's answer is unknown, so the next tick reads the worker
  | 'reconciling'

  // the worker reports the attempt going
  | 'running'

  // the worker reported a result, and the tick is parsing its value
  | 'closing'

  // settled with an outcome
  | 'succeeded'

  // settled as failed or timed out
  | 'failed'

  // the run waits again, and the attempt spends nothing
  | 'returned'

  // settled after a `cancel` entry under its key
  | 'cancelled';

export type ReturnReason = 'capacity' | 'host-unavailable' | 'usage-limit' | 'lost';

export interface StoredAttempt {
  readonly attemptId: string;
  readonly item: string;
  readonly itemType: string;
  readonly flow: string;
  readonly key: string;
  readonly step: string;
  readonly recipe: string;

  // true for an item on a draft
  readonly try: boolean;

  // the hash of the version the attempt was claimed under
  readonly version: string;

  // the display number
  readonly attempt: number;
  readonly input: unknown;
  readonly pool: string;
  readonly state: AttemptState;
  readonly session: string | null;

  // what the worker recorded at the start; null before it started
  readonly recorded: Readonly<Record<string, string>> | null;

  // the newest attempt under the key that the run's `continues` names
  readonly continues: HostedAttempt | null;

  // null before a reading reported it
  readonly usage: Usage | null;

  // ms since the epoch
  readonly claimedAt: number;

  // ms since the epoch; null before the worker started the attempt
  readonly startedAt: number | null;

  // true once a `cancel` entry under the key committed after the claim
  readonly cancelled: boolean;
}

export interface AttemptStateWrite {
  readonly attemptId: string;
  readonly state: 'reconciling' | 'running' | 'closing';

  // the worker's answer, when the move is a start
  readonly started?: {
    readonly session: string | null;
    readonly recorded: Readonly<Record<string, string>>;

    // ms since the epoch
    readonly startedAt: number;
  };
}

export interface AttemptReadingWrite {
  readonly attemptId: string;
  readonly usage: Usage;

  // ms since the epoch
  readonly lastActivityAt: number;
}

export interface SettleWrite {
  readonly attemptId: string;
  readonly state: 'succeeded' | 'failed' | 'cancelled';
  readonly settled: Settled;

  // for `done`, the value the outcome's schema parsed; null for every other end
  readonly value: unknown;

  // null when the attempt never started
  readonly usage: Usage | null;
  readonly touched: Touched;
}

export interface ReturnWrite {
  readonly attemptId: string;
  readonly reason: ReturnReason;

  // null when the attempt never started
  readonly usage: Usage | null;
}

export type HistoryWrite =
  | { readonly kind: 'cancel'; readonly item: string; readonly key: string; readonly step: string }
  | { readonly kind: 'retry'; readonly item: string; readonly key: string };

type DistributiveOmit<T, K extends PropertyKey> = T extends unknown ? Omit<T, K> : never;

// a fact before the outbox gives it its sequence and its time as text
export type FactDraft = DistributiveOmit<Fact, 'sequence' | 'at'>;

export interface FactWrite {
  readonly fact: FactDraft;

  // ms since the epoch
  readonly at: number;
}

export interface FactsRead {
  // 0 for the oldest fact the outbox holds
  readonly after: number;

  // null for no upper bound
  readonly through: number | null;
  readonly limit: number;
}

// A sink and a reporter each keep a cursor under their own name.
export interface OutboxReader {
  readonly kind: 'sink' | 'reporter';
  readonly name: string;
}

export interface OutboxCursor {
  // the last sequence a sink stored, or a reporter passed
  readonly sequence: number;

  // the last sequence of the batch a sink answered `retry` to; null when no batch waits
  readonly retryThrough: number | null;
}

// `returns`: the pool's returns in a row; `until`: ms since the epoch, before which the claim takes
// nothing from the pool
export interface PoolBackoff {
  readonly returns: number;
  readonly until: number;
}

// The server's store. `withTransaction` runs `work` in one write transaction, which commits when
// `work` resolves and rolls back when it rejects.
export interface DispatchStore {
  readonly withTransaction: <T>(work: (transaction: StoreTransaction) => Promise<T>) => Promise<T>;
}

export type Claimed =
  | {
      readonly kind: 'claimed';
      readonly attemptId: string;
      readonly item: string;
      readonly key: string;
      readonly pool: string;
    }
  | {
      readonly kind: 'none';

      // wanted runs that took no seat
      readonly waiting: number;
      readonly blocked: readonly { readonly limit: string; readonly waiting: number }[];
    };
