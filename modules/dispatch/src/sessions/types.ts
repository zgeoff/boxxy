import type {
  ActorRef,
  AtcSessionId,
  AttemptId,
  AttemptRow,
  ClaimStore,
  Instant,
  ItemView,
  KeptSession,
  LoadedRules,
  NewId,
  TranscriptArchive,
  WorkerKind,
} from '@boxxy/model';

export interface ForgetSessionsInput {
  readonly store: ClaimStore;
  readonly worker: WorkerKind;
  readonly archive: TranscriptArchive;
  readonly rules: LoadedRules;
  readonly actor: ActorRef;
  readonly now: Instant;
  readonly newId: NewId;

  // a signal that aborts once the budget has passed, which bounds one session's transcript copy
  readonly createCopySignal: (budgetMs: number) => AbortSignal;
}

// The sessions this tick forgot, and those whose forget the worker did not confirm. A failed
// forget is tried again on the next tick.
export interface ForgetReport {
  readonly forgotten: readonly AtcSessionId[];
  readonly failed: readonly AtcSessionId[];

  // the strays with no session whose lookup by the spawn name threw; tried again on the next tick
  readonly unread: readonly UnreadStray[];

  // the sessions whose transcript copy threw or ran past its budget, or whose row store threw, and
  // the strays with no session whose missing row's store threw; cleanup closed each all the same
  readonly unsaved: readonly UnsavedTranscript[];
}

export type UnsavedTranscript =
  | { readonly session: AtcSessionId; readonly error: unknown }
  | { readonly session: null; readonly attempt: AttemptId; readonly error: unknown };

export interface UnreadStray {
  readonly attempt: AttemptId;
  readonly error: unknown;
}

export interface KeptForgetInput {
  readonly kept: KeptSession;

  // null when the store has no such item
  readonly item: ItemView | null;

  // the latest attempt that the kept session carries
  readonly latest: AttemptRow | null;
  readonly now: Instant;
}
