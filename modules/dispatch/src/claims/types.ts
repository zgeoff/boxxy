import type {
  ActorRef,
  AgentSessionId,
  AtcSessionId,
  AttemptId,
  CallerIdentity,
  CapacityBackoff,
  Claim,
  ClaimStore,
  CommitSha,
  Forge,
  ForgeCommit,
  Friction,
  GitSource,
  Instant,
  ItemId,
  KeptSession,
  LoadedRules,
  NewId,
  RepoName,
  RunnerId,
  TranscriptState,
  WakeSource,
  WorkerKind,
} from '@boxxy/model';

// What the server reads from its configuration and the rules checkout for a spawn request. A
// module reads no files, so the claim gets these as input.
export interface SpawnSettings {
  // the worker target every session starts on
  readonly target: string;

  // each repo's folder on the target, or the git source that atc clones on it
  readonly repos: ReadonlyMap<RepoName, string | GitSource>;

  // the text of each prompt template, by its path in the rules checkout
  readonly prompts: ReadonlyMap<string, string>;
}

export interface ClaimInput {
  readonly store: ClaimStore;
  readonly runner: RunnerId;
  readonly rules: LoadedRules;
  readonly now: Instant;
  readonly newId: NewId;

  // the runner's memory of the pools in backoff
  readonly backoff: CapacityBackoff;
  readonly spawn: SpawnSettings;

  // reads the checks that a `checkPassed` condition names, and the commits of the attempt that
  // `previous` describes; null on a server with no `github` section, where no such condition
  // passes and `previous` holds no commits
  readonly forge?: Forge | null;

  // the items that the runner's tick claimed already; the claim gives no second pick of one
  readonly claimed?: ReadonlySet<ItemId>;
}

export interface StartClaimInput {
  readonly store: ClaimStore;
  readonly worker: WorkerKind;
  readonly rules: LoadedRules;
  readonly claim: Extract<Claim, { kind: 'start' }>;
  readonly repos: ReadonlySet<RepoName>;
  readonly now: Instant;
  readonly newId: NewId;
  readonly backoff: CapacityBackoff;
}

// A session that the worker started for a claim, as the start's answer or a reading shows it.
export interface StartedSession {
  readonly via: 'start' | 'reconcile';
  readonly atcSession: AtcSessionId;
  readonly agentSession: AgentSessionId | null;
  readonly caller: CallerIdentity | null;

  // the kept session that the claim woke; null when the claim wanted none or found none
  readonly kept: KeptSession | null;

  // true when the claim wanted a kept session and the session is a fresh one
  readonly resumeFallback: boolean;
}

export interface ResumeClaimInput {
  readonly store: ClaimStore;
  readonly worker: WorkerKind;
  readonly rules: LoadedRules;
  readonly claim: Extract<Claim, { kind: 'wake' }>;
  readonly repos: ReadonlySet<RepoName>;
  readonly now: Instant;
  readonly newId: NewId;
  readonly backoff: CapacityBackoff;
}

export interface RequestWakeInput {
  readonly store: ClaimStore;
  readonly attempt: AttemptId;
  readonly by: WakeSource;
  readonly actor: ActorRef;
  readonly now: Instant;
  readonly newId: NewId;
}

// The failed latest attempt of the phase that a claim continues from, as the attempt's input
// holds it under `previous`.
export interface Previous {
  readonly attempt: AttemptId;
  readonly number: number;
  readonly failure: string | null;
  readonly exitDetail: string | null;

  // from its start, or its claim when it never started, to its end
  readonly ranMs: number | null;

  // the pull request the attempt linked, else the latest build pull request of the item; `state`
  // and `head` as the forge read them, or the stored state and no head when the read failed
  readonly pullRequest: PreviousPullRequest | null;

  // the newest 30 commits of the pull request, newest first; null when there is no pull request,
  // or when the forge read failed or stopped short of the head, and `commitsError` says why
  readonly commits: readonly PreviousCommit[] | null;
  readonly commitsError: string | null;

  // its close-out when it sent one; else null, and `notes` holds its progress notes
  readonly closeOut: PreviousCloseOut | null;
  readonly notes: readonly PreviousNote[];
  readonly transcript: PreviousTranscript;
}

export interface PreviousPullRequest {
  readonly url: string;
  readonly number: number;
  readonly state: 'open' | 'closed' | 'merged';
  readonly head: CommitSha | null;
}

export interface PreviousCommit {
  readonly sha: CommitSha;

  // the first line of the message
  readonly subject: string;
}

export interface PreviousCloseOut {
  readonly outcome: string | null;

  // the reason, or the question, of a close-out that holds one
  readonly reason: string | null;
  readonly friction: readonly Friction[];
}

interface PreviousNote {
  readonly at: Instant;
  readonly text: string;
}

// `not-saved`: cleanup has not saved the transcript yet
interface PreviousTranscript {
  readonly state: TranscriptState | 'not-saved';
  readonly command: string;
}

// What the forge read gave for the commits of `previous`.
export type PreviousReading =
  | { readonly kind: 'none' }
  | {
      readonly kind: 'pull-request';
      readonly state: PreviousPullRequest['state'];
      readonly head: CommitSha;
      readonly commits: readonly ForgeCommit[];
    }
  | { readonly kind: 'failed'; readonly reason: string };
