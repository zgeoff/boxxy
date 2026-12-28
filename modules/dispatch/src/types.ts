import type {
  EvaluationVerdict,
  FlowFault,
  GoingEffect,
  KeyReturns,
  ManifestMatch,
  SavedVersion,
} from '@boxxy/engine';
import type { Match, SortKey } from '@boxxy/kit';
import type {
  Fact,
  HistoryEntry,
  HostedAttempt,
  ItemFiled,
  ItemVersion,
  RanWith,
  ReturnReason,
  Settled,
  Touched,
  Usage,
} from '@boxxy/model';

// The live version's limits and pools, as kit objects or as its manifest names them. The claim walks
// the pools in this order.
export interface Policy {
  readonly limits: readonly PolicyLimit[];
  readonly pools: readonly { readonly name: string }[];
}

export interface PolicyLimit {
  readonly name: string;
  readonly max: number;
  readonly counts: Match | ManifestMatch;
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

export type EvaluationRead = Omit<StoredEvaluation, 'filings' | 'faults'>;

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

  // `evaluated`: the flow ran, so it read each message of a name it awaits again, and each such
  // wait received since it began is a new one. `carried`: no flow ran, and each stored wait it
  // still awaits keeps its start and its report.
  readonly waits: 'evaluated' | 'carried';

  // every wanted run of the item; the write removes each stored one this list lacks
  readonly wanted: readonly WantedRun[];
}

// One store transaction. Every call inside it commits together, or none does.
export interface StoreTransaction {
  // every wanted run of every item, or of the item when the call names one
  readonly readWantedRuns: (item?: string) => Promise<readonly StoredWantedRun[]>;

  // The first wanted time of each of the item's keys that has a wanted run or an attempt: the
  // wanted run's, or else the newest attempt's.
  readonly readWantedTimes: (item: string) => Promise<readonly WantedTime[]>;

  // the seats held, by limit name; a limit with none is left out
  readonly readSeatCounts: () => Promise<ReadonlyMap<string, number>>;

  // the item's change count, or null for an item the store has never counted
  readonly readChanges: (item: string) => Promise<number | null>;

  // the change count the item's stored evaluation was computed at; 0 before its first, and null for
  // an item the store has never counted
  readonly readEvaluatedChanges: (item: string) => Promise<number | null>;

  // the item's stored evaluation, without its filings and faults; null before its first
  readonly readEvaluation: (item: string) => Promise<EvaluationRead | null>;

  // the faults of the item's stored evaluation; empty before its first
  readonly readFaults: (item: string) => Promise<readonly FlowFault[]>;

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

  // every attempt that has not settled or returned, of every item or of the item when the call names
  // one, oldest claim first
  readonly readOpenAttempts: (item?: string) => Promise<readonly StoredAttempt[]>;

  // Writes the attempt's new state, with what the worker recorded when the move is a start.
  readonly writeAttemptState: (write: AttemptStateWrite) => Promise<void>;

  // the usage and the last activity of the attempt's newest `going` reading
  readonly writeAttemptReading: (write: AttemptReadingWrite) => Promise<void>;

  // Every attempt still to forget, oldest claim first: each one of an ended item with no open
  // attempt, and each closed one a newer attempt of its run replaced. The second kind leaves out runs
  // tied by continuations, and each `not-now` return that has a session or may still get one.
  readonly readForgettable: () => Promise<readonly ForgettableAttempt[]>;

  // Marks the attempt forgotten, which takes it out of every later forgettable read.
  readonly writeForgotten: (write: ForgottenWrite) => Promise<void>;

  // Stores the session of a start that answered once the attempt had ended, and leaves the attempt to
  // forget again, since an earlier forget named no session.
  readonly writeLateSession: (write: LateSessionWrite) => Promise<void>;

  // Stores the failure of the attempt's latest forget, and leaves it to forget on the next pass.
  readonly writeForgetFailure: (write: ForgetFailureWrite) => Promise<void>;

  // Writes the attempt's history entry and its end state, frees its seats, and adds 1 to the item's
  // change count.
  readonly writeSettle: (write: SettleWrite) => Promise<void>;

  // Writes the attempt as `returned` with its reason, frees its seats, and adds 1 to the item's
  // change count.
  readonly writeReturn: (write: ReturnWrite) => Promise<void>;

  // Appends the entry to the item's history, and adds 1 to the item's change count. A `cancel`,
  // `retry` or `report` entry adds 1 only when the item's stored evaluation read its key, or when the
  // item has none.
  readonly writeHistoryEntry: (write: HistoryWrite) => Promise<void>;

  // oldest first
  readonly readHistory: (item: string) => Promise<readonly HistoryEntry[]>;

  // The item's history up to the first claim under the key, and what that claim's attempt recorded
  // at its start. Null when no attempt was ever claimed under the key.
  readonly readClaimCut: (item: string, key: string) => Promise<ClaimCut | null>;

  // Copies the `from` item's history entries up to `through` into the item, under the same
  // sequences, as entries that need no fact of their own. Counts no change.
  readonly writeCopiedHistory: (write: CopiedHistoryWrite) => Promise<void>;

  // Each key's count of lost attempts since its latest `retry` entry, with the reason and the detail
  // of its newest return. A key with no return is left out.
  readonly readReturns: (item: string) => Promise<Readonly<Record<string, KeyReturns>>>;

  readonly removeWantedRun: (item: string, key: string) => Promise<void>;

  // Appends the fact to the outbox with the next sequence, which rises by one per fact with no gap,
  // and returns that sequence. Each item whose change count the transaction moved takes as its
  // cause the transaction's first fact about that item, or else the transaction's first fact.
  readonly writeFact: (write: FactWrite) => Promise<number>;

  // Writes the item, open, and counts its first change, so the refresh loop evaluates it.
  readonly writeItem: (item: ItemWrite) => Promise<void>;

  // null for a key the store holds no item under
  readonly readItem: (key: string) => Promise<StoredItem | null>;

  // oldest filing first
  readonly readItems: (read: ItemsRead) => Promise<readonly StoredItem[]>;

  // Each message each open item's stored evaluation awaits, oldest filing first, with the item's
  // newest `report.sent` fact from the evaluation that began the wait or an earlier one. With an
  // item key, only that item's messages.
  readonly readAwaitingItems: (item?: string) => Promise<readonly AwaitingItem[]>;

  // Writes the parts the edit gives, and adds 1 to the item's change count.
  readonly writeItemEdit: (edit: ItemEdit) => Promise<void>;

  // Marks the item ended and removes its wanted runs. Writes a `filed-item-ended` entry into each
  // open item whose stored evaluation filed under the item's key.
  readonly writeItemEnd: (end: ItemEnd) => Promise<void>;

  // Adds 1 to the change count of each open item on `live` whose stored evaluation ran on another
  // version than the one with this hash.
  readonly writeLiveChange: (version: string) => Promise<void>;

  // Saves the version and marks it live, and marks the version that was live as not live. A version
  // saved already keeps its row and becomes the live one.
  readonly writeLiveVersion: (version: SavedVersion) => Promise<void>;

  // Each saved version that is live, that an open attempt was claimed under, or that a fact was
  // decided under which one of the named reporters has yet to pass.
  readonly readKeptVersions: (reporters: readonly string[]) => Promise<readonly KeptVersion[]>;
  readonly readVersionSaved: (hash: string) => Promise<boolean>;

  // Removes each saved version that none of those three holds.
  readonly removeUnusedVersions: (reporters: readonly string[]) => Promise<void>;

  // the key of each open item that changed since its stored evaluation, oldest filing first
  readonly readStaleItems: () => Promise<readonly string[]>;

  // the record sequence of the item's cause, from the last transaction that moved its change count
  // and wrote a fact; null when no such transaction wrote one
  readonly readCause: (item: string) => Promise<number | null>;

  // each key the item has filed under, as the store holds them
  readonly readFilings: (item: string) => Promise<readonly string[]>;

  // each key of the item with an attempt open, and each of its stored filing keys whose item is open
  readonly readGoing: (item: string) => Promise<readonly GoingKey[]>;

  // the facts after `after` and up to `through`, oldest first, at most `limit` of them
  readonly readFacts: (read: FactsRead) => Promise<readonly Fact[]>;

  // the sequence of the newest fact; 0 when the outbox holds none
  readonly readFactsHead: () => Promise<number>;

  // every fact about the item, oldest first
  readonly readItemFacts: (item: string) => Promise<readonly Fact[]>;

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

export type { KeyReturns } from '@boxxy/engine';

export interface KeptVersion {
  readonly version: SavedVersion;
  readonly live: boolean;
}

export type { ReturnReason } from '@boxxy/model';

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

  // the worker the claim named; null for an attempt claimed before the store kept it
  readonly worker: string | null;

  // the function or process the claim's recipe runs; null for any other worker
  readonly function: string | null;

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

  // The run's own earlier attempt whose session this one can pick up: the newest one before it, past
  // each `not-now` return with no session, when a `not-now` return ended it on the same worker and
  // function and no retry followed. Null when that attempt ended any other way.
  readonly resumable: HostedAttempt | null;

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

export interface ForgettableAttempt {
  readonly attemptId: string;
  readonly item: string;
  readonly session: string | null;

  // the worker the claim named; null for an attempt claimed before the store kept it, whose claim
  // fact the store could not find
  readonly worker: string | null;

  // the function or process the claim's recipe runs; null for any other worker
  readonly function: string | null;

  // the error of the latest forget that failed; null when none has failed
  readonly failure: string | null;
}

export interface ForgottenWrite {
  readonly attemptId: string;

  // ms since the epoch
  readonly at: number;
}

export interface LateSessionWrite {
  readonly attemptId: string;
  readonly session: string | null;
}

export interface ForgetFailureWrite {
  readonly attemptId: string;
  readonly failure: string;

  // ms since the epoch
  readonly at: number;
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

  // the worker's words; null for a lost attempt
  readonly detail: string | null;

  // null when the attempt never started
  readonly usage: Usage | null;
}

export type HistoryWrite =
  | { readonly kind: 'cancel'; readonly item: string; readonly key: string; readonly step: string }
  | { readonly kind: 'retry'; readonly item: string; readonly key: string }
  | {
      readonly kind: 'filed-item-ended';
      readonly item: string;

      // the filed item's key, as the store holds it
      readonly key: string;
      readonly reason: string;
      readonly value: unknown;
    }
  | {
      readonly kind: 'report';
      readonly item: string;
      readonly key: string;
      readonly report: string;
    }
  | {
      readonly kind: 'message';
      readonly item: string;
      readonly name: string;
      readonly value: unknown;
      readonly by: string;
    }
  | { readonly kind: 'close'; readonly item: string; readonly reason: string };

export type FiledBy = ItemFiled['filedBy'];

export interface StoredItem {
  readonly key: string;
  readonly type: string;
  readonly title: string;
  readonly body: string | null;

  // as filed or last edited
  readonly fields: Readonly<Record<string, unknown>>;
  readonly version: ItemVersion;

  // the flow the item type's route picked at filing
  readonly flow: string;
  readonly filedBy: FiledBy;

  // the try the item runs for, which scopes its filing keys; null for every other item
  readonly try: string | null;

  // ms since the epoch
  readonly filedAt: number;

  // the past item a try item copies; null for every other item
  readonly copy: ItemCopy | null;

  // null while the item is open
  readonly ended: { readonly reason: string; readonly value: unknown } | null;
}

// A try item that copies a past item's history up to the first claim under `at`, so its flow asks
// for that run first.
export interface ItemCopy {
  readonly from: string;
  readonly at: string;

  // the newest history sequence the copy holds from the past item
  readonly through: number;

  // what the past item's first attempt under `at` recorded at its start, passed to each start under
  // `at`; null when that attempt never started
  readonly rerun: Readonly<Record<string, string>> | null;
}

export type ItemWrite = Omit<StoredItem, 'ended'>;

// the history up to the first claim under a key
export interface ClaimCut {
  // the newest history sequence at the claim; 0 for an empty history
  readonly through: number;
  readonly history: readonly HistoryEntry[];

  // what the claim's attempt recorded at its start; null when it never started
  readonly recorded: Readonly<Record<string, string>> | null;
}

export interface CopiedHistoryWrite {
  readonly item: string;
  readonly from: string;
  readonly through: number;

  // the past item's try, whose scope each copied filing key drops; null for an item of no try
  readonly unscope: string | null;
}

// each part the edit leaves out stays as it was
export interface ItemEdit {
  readonly key: string;
  readonly title?: string;
  readonly body?: string;
  readonly fields?: Readonly<Record<string, unknown>>;
}

export interface ItemEnd {
  readonly key: string;
  readonly reason: string;
  readonly value: unknown;
}

// each filter left out matches every item
export interface ItemsRead {
  readonly type?: string;

  // true for open items alone, false for ended items alone
  readonly live?: boolean;

  // only the items that the source of this name filed
  readonly source?: string;
}

// one message an open item's flow awaits
export interface AwaitingItem {
  readonly item: string;
  readonly message: string;

  // the item's newest report sent before the wait began; null when it sent none
  readonly report: SentReport | null;
}

export interface SentReport {
  readonly key: string;

  // the report's name in the flow
  readonly name: string;

  // as the report's schema parsed it
  readonly value: unknown;
}

// a key with an attempt open, or a filing key whose item is open, with the effect that holds it
export interface GoingKey {
  readonly key: string;
  readonly effect: GoingEffect;
}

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
