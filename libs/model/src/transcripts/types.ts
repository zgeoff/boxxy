import type { AtcSessionId, AttemptId, AttemptRow, Instant } from '../types.ts';

// One message of a session's conversation, as atc's transcript read returns it: user and assistant
// messages, with each tool use as its name and a summary of its input.
export interface TranscriptRow {
  readonly role: 'user' | 'assistant';
  readonly text: string;
  readonly tools: readonly TranscriptTool[];

  // when the message was written, in epoch milliseconds; null when atc's log holds no time
  readonly at: number | null;
}

export interface TranscriptTool {
  readonly name: string;
  readonly input: string;
}

// The record atc keeps of a session: its workspace, and the worktrees, branches and pull requests
// it may touch beyond it.
export interface SessionRecord {
  readonly session: string;
  readonly target: string;
  readonly revision: number;
  readonly updatedAt: string;
  readonly scope: {
    readonly workspace: {
      readonly path: string;
      readonly branch: string | null;
      readonly repoURL: string | null;
      readonly sha: string | null;
    };
    readonly worktrees: readonly { readonly path: string; readonly branch: string | null }[];
    readonly branches: readonly { readonly name: string; readonly repo: string }[];
    readonly pullRequests: readonly {
      readonly repo: string;
      readonly number: number;
      readonly url: string;
      readonly branch: string;
    }[];
  };
}

// `rows` reads the later pages only as it is iterated, and throws when a page read fails.
// `unsupported`: the worker keeps no transcript it can read for the session's agent.
export type TranscriptRead =
  | { readonly kind: 'read'; readonly rows: AsyncIterable<TranscriptRow> | Iterable<TranscriptRow> }
  | { readonly kind: 'absent' }
  | { readonly kind: 'unsupported'; readonly reason: string };

// `record` is null when atc holds none for the session
export type SessionRecordRead =
  | { readonly kind: 'read'; readonly record: SessionRecord | null }
  | { readonly kind: 'absent' };

// `saved`: the archive file holds the session's transcript. `missing`: cleanup could not save it,
// and `error` says why.
export type TranscriptState = 'saved' | 'missing';

// One attempt's part of the archive of the session it ran in. A kept session carries several
// attempts, and each has its own row that points at the one file.
export interface AttemptTranscriptRow {
  readonly attempt: AttemptId;
  readonly state: TranscriptState;

  // the file, relative to the transcripts folder; null when the state is `missing`
  readonly path: string | null;

  // the gzipped file's size, and its transcript rows, the header left out, when the row was saved
  readonly bytes: number | null;
  readonly rows: number | null;
  readonly savedAt: Instant | null;
  readonly error: string | null;
}

// The first line of an archive file.
export interface TranscriptHeader {
  readonly atcSession: AtcSessionId;

  // null when atc holds no record for the session
  readonly record: SessionRecord | null;

  // atc's last word on why the session ended, from its latest attempt
  readonly exitDetail: string | null;
}

// The worker port's reads of a session before cleanup forgets it.
export interface TranscriptWorker {
  // the session's whole conversation, oldest first; throws when the worker gives no answer, or
  // refuses for any cause but an unknown session or an agent it cannot read
  readTranscript: (session: AtcSessionId) => Promise<TranscriptRead>;

  // the record the worker keeps of the session; throws as a transcript read does
  readSessionRecord: (session: AtcSessionId) => Promise<SessionRecordRead>;
}

// The store's reads of the attempts of a session and of their transcript rows.
export interface TranscriptStoreReader {
  // every attempt that the session carries, oldest first
  listSessionAttempts: (session: AtcSessionId) => Promise<AttemptRow[]>;

  // null until cleanup saves the attempt's transcript or records it missing
  readAttemptTranscript: (attempt: AttemptId) => Promise<AttemptTranscriptRow | null>;
}
