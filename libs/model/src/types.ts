import type { ContentHash, JsonValue } from '@boxxy/content-hash';
import type { z } from 'zod';
import type { CloseOut } from './closeouts/types.ts';
import type { HoldReason, Position } from './pipeline/types.ts';
import type { MergeAnswer } from './ports/types.ts';
import type { brandSchemas } from './rows/brand-schemas.ts';

type BrandOf<K extends keyof typeof brandSchemas> = z.output<(typeof brandSchemas)[K]>;

export type Instant = BrandOf<'instant'>;

export type Minutes = number;

export type ItemId = BrandOf<'itemId'>;

// The short reference of an item, such as `i-12`.
export type ItemRef = BrandOf<'itemRef'>;

export type AttemptId = BrandOf<'attemptId'>;

export type DecisionId = BrandOf<'decisionId'>;

export type CapacityRefusalId = BrandOf<'capacityRefusalId'>;

// A bare UUID version 7. The outbox row's fact ID, an evidence ID that a close-out cites, and
// each ID in `settled.criteria[].evidence` all have this one brand.
export type FactId = BrandOf<'factId'>;

export type RunnerId = BrandOf<'runnerId'>;

export type AtcSessionId = BrandOf<'atcSessionId'>;

export type AgentSessionId = BrandOf<'agentSessionId'>;

export type CommitSha = BrandOf<'commitSha'>;

export type RepoName = BrandOf<'repoName'>;

export type CriterionId = BrandOf<'criterionId'>;

export interface PullRequestRef {
  readonly repo: RepoName;
  readonly number: number;
}

export type ItemKindName = BrandOf<'itemKindName'>;

export type RelationTypeName = BrandOf<'relationTypeName'>;

export type PhaseName = BrandOf<'phaseName'>;

export type PipelineName = BrandOf<'pipelineName'>;

export type PoolName = BrandOf<'poolName'>;

export type LimitName = BrandOf<'limitName'>;

export type RecipeName = BrandOf<'recipeName'>;

export type WorkerKindName = BrandOf<'workerKindName'>;

export type SourceName = BrandOf<'sourceName'>;

export type StreamName = BrandOf<'streamName'>;

export type LeverKind = `${string}.${string}`;

export type RecipeHash = BrandOf<'recipeHash'>;

export type SnapshotHash = BrandOf<'snapshotHash'>;

export type RulesVersion = BrandOf<'rulesVersion'>;

// A name from a phase kind's `outcomes` list.
export type OutcomeName = BrandOf<'outcomeName'>;

export interface ConceptPin {
  readonly ref: `${string}@${number}`;
  readonly sourceHash: ContentHash;
}

export type Actor =
  | { readonly kind: 'owner' }
  | { readonly kind: 'attempt'; readonly attempt: AttemptId }
  | { readonly kind: 'runner'; readonly runner: RunnerId }
  | { readonly kind: 'hook'; readonly attempt: AttemptId };

export type ActorRef =
  | 'boxxy:owner:local'
  | `boxxy:runner:${string}`
  | `boxxy:attempt:${string}`
  | `boxxy:hook:${string}`;

// A proven caller: who runs an attempt's session, or who sent a request. The core compares two
// of these for equality, on both fields, and reads nothing else from them.
// What atc answered when it refused a spawn: its code, the cause under that code, and its text.
export interface RefusalDetail {
  readonly code: string;
  readonly problem: string | null;
  readonly message: string;
}

export interface CallerIdentity {
  readonly issuer: string;
  readonly subject: string;
}

export type EvidenceKind =
  | 'pull_request'
  | 'commit'
  | 'test'
  | 'ci-run'
  | 'live-check'
  | 'check'
  | 'verdict';

export interface Criterion {
  readonly id: CriterionId;
  readonly text: string;
  readonly evidence: readonly FactId[];

  // each one in the rules file's `criterionTags`; absent on a line with none
  readonly tags?: readonly string[];

  // the CI check run that proves the line: the build cites no evidence for it, and merge
  // requires it
  readonly check?: string;
}

export type DesignMode = 'agent' | 'attended';

// How dispatch reads an attempt's session. Only design gives 'attended' in v1.
export type SessionMode = 'agent' | 'attended';

// v1 writes `claude_code` only. The second value keeps the telemetry tables' other product.
export type Product = 'claude_code' | 'codex';

// The fields of an item that a filter reads. The one v1 field is the design mode, and an item
// that sets none runs in agent mode.
export interface ItemFields {
  readonly designMode?: DesignMode;

  // the security mark: the item's work concerns a security weakness
  readonly security?: true;
}

export interface ItemRow {
  readonly id: ItemId;

  // the store numbers an item when it files it, and never gives a number twice
  readonly ref: ItemRef;
  readonly kind: ItemKindName;
  readonly repo: RepoName;
  readonly title: string;
  readonly outcome: string;

  // markdown: context, scope, permissions and notes for the agent, as the owner wrote it
  readonly body: string;
  readonly acceptance: readonly Criterion[];
  readonly fields: ItemFields;

  // free short strings: `item.file` sets them, and `item.edit` replaces the whole list
  readonly labels: readonly string[];
  readonly foundInAttempt: AttemptId | null;
  readonly filedBy: ActorRef;
  readonly filedAt: Instant;
  readonly closedAt: Instant | null;
  readonly closeReason: string | null;

  // state of the item between two attempts, which no fact carries
  readonly keptSession: KeptSession | null;
}

export interface KeptSession {
  readonly atcSession: AtcSessionId;

  // the worker target the session runs on, as `SpawnRequest.target` has it
  readonly target: string;
  readonly attempt: AttemptId;
  readonly keptAt: Instant;
  readonly caller: CallerIdentity | null;
}

// Append-only: no procedure edits or removes a note.
export interface NoteRow {
  readonly item: ItemId;

  // 1, 2, 3… per item
  readonly seq: number;
  readonly text: string;
  readonly by: ActorRef;
  readonly at: Instant;
}

export type ItemState =
  | 'held'
  | 'idea'
  | 'ready'
  | 'running'
  | 'blocked'
  | 'waiting'
  | 'done'
  | 'archived';

export type WaitingReason =
  | 'pull request open'
  | 'no pull request linked'
  | 'pull request closed unmerged'

  // the item's step waits on the named wait kind
  | `wait:${string}`
  | HoldReason;

export type DerivedState =
  | { readonly state: Exclude<ItemState, 'waiting' | 'held'> }
  | { readonly state: 'waiting'; readonly reason: WaitingReason }
  | { readonly state: 'held'; readonly reason: string };

// A row of `item.list`: the view without the body, which can be long.
export type ItemListView = Omit<ItemView, 'body'>;

// What a worker session sees of an item: the view without the kept session, which holds the
// caller and the atc session of another session.
export type SessionItemView = Omit<ItemView, 'keptSession'>;

export type SessionItemListView = Omit<ItemView, 'keptSession' | 'body'>;

export interface ItemView extends ItemRow {
  readonly derived: DerivedState;
  readonly position: Position;
}

export interface RelationRow {
  readonly source: ItemId;
  readonly target: ItemId;
  readonly type: RelationTypeName;
  readonly addedBy: ActorRef;
  readonly addedAt: Instant;
  readonly removedAt: Instant | null;
}

export interface LeverRow {
  readonly seq: number;
  readonly kind: LeverKind;
  readonly item: ItemId;
  readonly until: Instant | null;
  readonly expiresAt: Instant | null;
  readonly reason: string | null;

  // only `item.retry --phase` sets it
  readonly phase: PhaseName | null;

  // the head of the pull request that the owner read; only the sign-off levers set it
  readonly head: CommitSha | null;
  readonly actor: ActorRef;
  readonly at: Instant;
}

export type AttemptState =
  | 'starting'
  | 'running'
  | 'reconciling'
  | 'sleeping'
  | 'waking'
  | 'closing'
  | 'succeeded'
  | 'failed';

export type LiveAttemptState = Exclude<AttemptState, 'succeeded' | 'failed'>;

export type ClosingCause =
  | 'closed-out'
  | 'timed-out'
  | 'item-closed'
  | 'stalled'
  | 'skill-missing'
  | 'turn-ended'
  | 'usage-limit';

export type ForcedFailure =
  | 'spawn-refused'
  | 'host-unavailable'
  | 'no-capacity'
  | 'spawn-lost'
  | 'session-lost'
  | 'resume-lost'
  | 'timed-out'
  | 'item-closed'
  | 'skill-missing'
  | 'stalled'
  | 'usage-limit';

export type KnownFailure = ForcedFailure | 'closeout-missing' | 'closeout-unsettleable';

// The engine's own outcomes. No phase kind may list any of the names. `skipped` takes the step's
// `skip` edge.
export type EngineOutcome = 'lost' | 'unsettleable' | 'skipped';

// Why a claim skipped a step: the first gate that said skip, and what it read.
export type SkipReason =
  | `no-criteria-tagged:${string}`
  | `check-passed:${string}`
  | `wait-skip:${string}`;

// each field holds a list of values, never one string
export type FieldValues = Readonly<Record<string, readonly string[]>>;

export interface AttemptRow {
  readonly id: AttemptId;
  readonly item: ItemId;
  readonly phase: PhaseName;
  readonly number: number;
  readonly runner: RunnerId;
  readonly recipeHash: RecipeHash;
  readonly rulesVersion: RulesVersion;

  // null on a skipped attempt, with the spawn request and its hash
  readonly pool: PoolName | null;
  readonly leaseGen: number;
  readonly spawnRequest: JsonValue | null;
  readonly spawnRequestHash: ContentHash | null;
  readonly state: AttemptState;
  readonly failure: string | null;
  readonly atcSession: AtcSessionId | null;

  // null: the worker gave no caller, and every session and hook call for the attempt is refused
  readonly caller: CallerIdentity | null;
  readonly claimedAt: Instant;
  readonly startedAt: Instant | null;
  readonly endedAt: Instant | null;

  // what `decide` saw; a wake and a rules reload match limits against these
  readonly fields: FieldValues;
  readonly mode: SessionMode;
  readonly round: number;
  readonly input: JsonValue;

  // 1 at the claim, one higher on each wake; every held seat carries it
  readonly holdGen: number;

  // the first valid close-out, never replaced
  readonly closeOut: CloseOut | null;
  readonly closeOutHash: ContentHash | null;
  readonly closeOutFact: FactId | null;
  readonly closing: ClosingCause | null;
  readonly closingAt: Instant | null;
  readonly suspendRequestedAt: Instant | null;
  readonly sleptAt: Instant | null;
  readonly wakeRequestedAt: Instant | null;
  readonly wokenAt: Instant | null;

  // when the session of a running attempt dropped, with no request of boxxy's; null once it runs
  // again, and on an attempt that woke from sleep
  readonly droppedAt: Instant | null;

  // how many times the session of this attempt dropped
  readonly drops: number;

  // the latest try to resume a `waking` attempt's session, and how many tries since it dropped or
  // woke; the backoff between tries reads both
  readonly resumeTriedAt: Instant | null;
  readonly resumeTries: number;
  readonly outcome: OutcomeName | EngineOutcome | null;

  // what the phase code returned, for an attempt settled as `closeout-unsettleable`
  readonly returnedOutcome: string | null;

  // always null: a spawn refused for capacity keeps no attempt, and the refusal is stored in its
  // own row
  readonly refusal: RefusalDetail | null;

  // atc's last word on why the session ended, from the latest `ended` reading; kept at the settle
  readonly exitDetail: string | null;
  readonly strayedAt: Instant | null;
  readonly sessionStoppedAt: Instant | null;
  readonly sessionForgottenAt: Instant | null;

  // the worker that runs the attempt, from its phase kind at the claim
  readonly worker: WorkerKindName;

  // A job's last action: when the runner marked it and the head it named, and the outside
  // system's answer, null until one came. A new action clears the answer.
  readonly actedAt: Instant | null;
  readonly actedHead: CommitSha | null;
  readonly actedAnswer: MergeAnswer | null;

  // the last read of a job that waited or acted, and the reason of its last wait
  readonly readAt: Instant | null;
  readonly waitReason: string | null;

  // why a skipped attempt skipped; null on every other attempt
  readonly skipReason: SkipReason | null;
}

export interface AttemptSessionRow {
  readonly attempt: AttemptId;
  readonly agentSession: AgentSessionId;
  readonly atcSession: AtcSessionId;
  readonly product: Product;
  readonly source: 'worker' | 'hook';
  readonly seenAt: Instant;
}

export interface LeaseRow {
  readonly item: ItemId;
  readonly phase: PhaseName;
  readonly attempt: AttemptId;
  readonly gen: number;
  readonly takenAt: Instant;
  readonly releasedAt: Instant | null;
}

// A limit's count is its rows with no `releasedAt`.
export interface LimitSeatRow {
  readonly limit: LimitName;
  readonly attempt: AttemptId;
  readonly holdGen: number;

  // taken past the limit's `max`, by a wake over the cap
  readonly overCap: boolean;
  readonly takenAt: Instant;
  readonly releasedAt: Instant | null;
}

export interface ObservationBoundary {
  readonly storeVersion: number;
  readonly pepysOffsets: Readonly<Record<StreamName, number>>;
}

// A limit's count and `max` at the moment of a pick.
export interface LimitCount {
  readonly limit: LimitName;
  readonly held: number;
  readonly max: number;
}

export interface DecisionRow {
  readonly id: DecisionId;
  readonly attempt: AttemptId;
  readonly item: ItemId;
  readonly kind: 'start' | 'wake';
  readonly pool: PoolName;
  readonly rulesVersion: RulesVersion;
  readonly snapshotHash: SnapshotHash;
  readonly storeVersion: number;
  readonly pepysOffsets: ObservationBoundary['pepysOffsets'];
  readonly faults: readonly FaultRecord[];

  // each limit that counts the pick, with its count before the seat was taken
  readonly limits: readonly LimitCount[];
  readonly at: Instant;
}

export interface FaultRecord {
  // the signal, gate, waiver or filter field name, or `propagation:<signal>:<relation>`
  readonly plugin: string;
  readonly kind: 'signal' | 'gate' | 'waiver' | 'admission' | 'propagation' | 'filter-field';
  readonly item: ItemId | null;
  readonly error: string;
}

export type EvidenceSource = 'hook' | 'trailer' | 'agent' | 'watch';

export interface EvidenceRow {
  readonly factId: FactId;
  readonly attempt: AttemptId;
  readonly kind: EvidenceKind;
  readonly ref: string;
  readonly observed: string | null;
  readonly source: EvidenceSource;
  readonly at: Instant;

  // the head the server read; set for `check` and `verdict`, null for every other kind
  readonly head: CommitSha | null;
}

export interface PullRequestRow {
  readonly repo: RepoName;
  readonly number: number;
  readonly attempt: AttemptId;

  // GitHub's own `id` of the pull request, which pepys builds its entity ID from
  readonly githubId: number;
  readonly url: string;
  readonly state: 'open' | 'closed' | 'merged';
  readonly mergedAt: Instant | null;
  readonly mergeCommit: CommitSha | null;
  readonly checkedAt: Instant;
}

export interface RunnerRow {
  readonly id: RunnerId;
  readonly heartbeatAt: Instant;
  readonly paused: boolean;

  // who paused the runner, when and why; all null while the runner runs, and null for a pause
  // that predates these columns
  readonly pausedAt: Instant | null;
  readonly pausedBy: ActorRef | null;
  readonly pauseReason: string | null;

  // when the notice for this pause was queued; null until then, and reset by each new pause
  readonly pauseNoticedAt: Instant | null;
}

// The session that gets each hold notice. The store holds at most one.
export interface NoticeSessionRow {
  // the session's atc gateway ID, `<daemon>.<incarnation>.<id>`
  readonly gatewayID: string;
  readonly setAt: Instant;
}

// What a paused-runner notice says, fixed when the notice is queued.
export interface PausedDetail {
  readonly pausedAt: Instant;
  readonly pausedBy: ActorRef;
  readonly reason: string | null;

  // the items ready to claim when the notice was queued
  readonly waiting: number;
}

// A notice for the `Notifier` port: a hold notice, a paused-runner notice, or a notify notice. The tick tries it
// again, with no cap, until atc takes it.
export type NoticeRow = NoticeRowBase &
  (
    | {
        readonly kind: 'hold';
        readonly item: ItemId;
        readonly reason: HoldReason;
        readonly pause: null;
      }
    | {
        readonly kind: 'runner-paused';
        readonly item: null;
        readonly reason: null;
        readonly pause: PausedDetail;
      }
    | {
        readonly kind: 'notify';
        readonly item: ItemId;
        readonly phase: PhaseName;
        readonly reason: string;
        readonly pause: null;
      }
  );

interface NoticeRowBase {
  readonly id: number;

  // set only on a notify notice; the column of any other row is null
  readonly phase?: PhaseName;
  readonly at: Instant;
  readonly tries: number;
  readonly sentAt: Instant | null;

  // the row's current key is `boxxy-notice:<id>:<keySeq>`
  readonly keySeq: number;

  // uncertain tries under the current key; 0 after each change of key
  readonly keyTries: number;

  // a tick sends the row once now >= nextTryAt; a new row holds its `at`
  readonly nextTryAt: Instant;
}

export type Effort = 'low' | 'medium' | 'high' | 'xhigh' | 'max';

export interface Recipe {
  readonly agent: string;
  readonly model: string;
  readonly effort: Effort;

  // the prompt template's path in the rules checkout
  readonly prompt: string;

  // the template of a rework round, when an earlier attempt of the phase succeeded; the claim
  // renders `prompt` when the recipe has none
  readonly reworkPrompt?: string;
  readonly source: SourceName;

  // the skills the phase needs; the recipe hash covers the list and the rules' pin
  readonly skills: readonly string[];

  // Verify recipes only. `builder`: the claim wakes the build's kept session, so the builder
  // grades its own work. `fresh`: a new session grades it.
  readonly session?: 'builder' | 'fresh';
}

export interface RecipeMaterial {
  readonly name: RecipeName;
  readonly recipe: Recipe;
  readonly promptHash: ContentHash;

  // only when the recipe has a `reworkPrompt`, so the hash of a recipe without one stays the same
  readonly reworkPromptHash?: ContentHash;
  readonly rulesVersion: RulesVersion;
}

export interface ResolvedRecipe extends RecipeMaterial {
  readonly hash: RecipeHash;
}

// How a repo's merged code ships. `release` with `then` ships when a deploy repo's bump of the
// release reaches its deploy tag.
export type ShipRule =
  | 'none'
  | { readonly 'deploy-tag': { readonly tag: string } }
  | {
      readonly release: { readonly prerelease?: boolean };
      readonly then?: { readonly repo: RepoName; readonly tag: string };
    };

// The ship watch's record that an item's merge commit shipped. One row for each item and commit.
export interface ItemShipped {
  readonly itemId: ItemId;

  // the merge commit of the item's latest merged pull request
  readonly commit: CommitSha;

  // `release-then-deploy` is the rule of a `release` with `then`
  readonly rule: 'deploy-tag' | 'release' | 'release-then-deploy';

  // the deploy tag, or the release tag for `release`
  readonly ref: string;

  // for `release-then-deploy`: the release tag that the deploy repo's bump names
  readonly release?: string;

  // when the watch saw it, not when it shipped
  readonly seenAt: Instant;
}
