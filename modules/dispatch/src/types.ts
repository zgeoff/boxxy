import type { EvaluationVerdict, FlowFault } from '@boxxy/engine';
import type { AnyLimit, AnyPool, SortKey } from '@boxxy/kit';

// the live version's limits and pools; the claim walks the pools in this order
export interface Policy {
  readonly limits: readonly AnyLimit[];
  readonly pools: readonly AnyPool[];
}

// The text fields a limit and a pool match a run on: the item's fields, the start's fields, then
// `type`, `step`, `recipe`, `worker` and `version`. A later field wins over an earlier one.
export type FieldBag = Readonly<Record<string, string>>;

// one wanted start of the item whose evaluation it belongs to
export interface WantedRun {
  readonly key: string;
  readonly step: string;
  readonly recipe: string;
  readonly input: unknown;
  readonly continues: string | null;
  readonly fields: FieldBag;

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
