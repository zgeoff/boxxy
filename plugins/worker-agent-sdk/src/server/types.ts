import type {
  Options,
  PermissionMode,
  SDKMessage,
  SDKResultError,
  SDKResultSuccess,
  ModelUsage as SdkModelUsage,
} from '@anthropic-ai/claude-agent-sdk';
import type { Clock } from '@zgeoff/std';

// runs the work once every earlier work for the same repo has ended
export type RepoTurns = <T>(repo: string, work: () => Promise<T>) => Promise<T>;

// the server install's configuration for worker-agent-sdk
export interface WorkerAgentSdkConfig {
  // the mirrors, worktrees, skills checkouts and session totals live under this folder
  readonly root: string;

  // by the name a recipe's `agent` setting gives
  readonly agents: Readonly<Record<string, AgentEntry>>;

  // each recipe for these steps must name an agent that lists the step
  readonly requireListed?: readonly string[];
}

export interface AgentEntry {
  // the whole environment of the agent's process, with each secret already resolved
  readonly env: Readonly<Record<string, string>>;

  // the most a recipe may give the agent
  readonly tools: readonly string[];

  // `dontAsk` when left out
  readonly permissionMode?: PermissionMode;

  // the only steps the agent may run; an agent whose env holds a credential lists them
  readonly steps?: readonly string[];

  // the only repos the agent may run in
  readonly repos?: readonly string[];
}

// What the host reads of the SDK's messages. The SDK's own messages fit it.
export type QueryMessage = { readonly type: Exclude<SDKMessage['type'], 'result'> } | SessionResult;

type ResultField = 'type' | 'subtype' | 'is_error' | 'total_cost_usd' | 'session_id';

export type SessionResult =
  | (Pick<SDKResultSuccess, ResultField | 'result' | 'structured_output'> & {
      readonly modelUsage: ModelTotals;
    })
  | (Pick<SDKResultError, ResultField | 'errors'> & { readonly modelUsage: ModelTotals });

export type ModelTotals = Readonly<
  Record<
    string,
    Pick<
      SdkModelUsage,
      'inputTokens' | 'outputTokens' | 'cacheReadInputTokens' | 'cacheCreationInputTokens'
    >
  >
>;

interface QueryParams {
  readonly prompt: string;
  readonly options: Options;
}

// the SDK's `query()`, which a test replaces with a scripted run
export type RunQuery = (params: QueryParams) => AsyncIterable<QueryMessage>;

// A session's running totals, as its latest result gave them. A resumed session's result counts
// every earlier query of the session too.
export interface SessionTotals {
  readonly models: ModelTotals;
  readonly costUSD: number;
}

// what the host keeps of a session it started, so an attempt that continues it can resume it
export interface SessionRecord {
  // the attempt whose folder holds the session's worktree, which each attempt that continues the
  // session resumes in
  readonly worktreeAttemptID: string;
  readonly repo: string | null;

  // the commit the session's worktree started at; null for a run with no repo
  readonly startCommit: string | null;
  readonly totals: SessionTotals;
}

export interface HostDependencies {
  readonly runQuery: RunQuery;
  readonly clock: Clock;

  // starts git, which the plug-in runs in each repo's mirror and worktrees
  readonly spawn: Spawn;

  // the environment git runs in, with the server's own git credentials
  readonly gitEnv: Readonly<Record<string, string | undefined>>;

  // the URL git clones a repo from, such as `acme/widgets`
  readonly toRemoteURL: (repo: string) => string;
}

// what the server install passes to the plug-in; the rest default to the SDK's query and GitHub
export type WorkerAgentSdkDependencies = Pick<HostDependencies, 'clock' | 'spawn' | 'gitEnv'> &
  Partial<Pick<HostDependencies, 'runQuery' | 'toRemoteURL'>>;

export interface SpawnOptions {
  readonly cwd: string;
  readonly env: Readonly<Record<string, string | undefined>>;

  // true to start the process in its own process group
  readonly detached?: boolean;
}

// what the plug-in reads of a subprocess it started
export interface SpawnedProcess {
  readonly pid: number;
  readonly stdout: { readonly text: () => Promise<string> };
  readonly stderr: { readonly text: () => Promise<string> };
  readonly exited: Promise<number>;
  readonly exitCode: number | null;
  readonly signalCode: string | number | null;
}

// Starts a subprocess with its output piped and its input closed.
export type Spawn = (argv: readonly string[], options: SpawnOptions) => SpawnedProcess;

// what the workspace code needs to reach a repo's mirror
export interface GitAccess {
  readonly root: string;
  readonly env: Readonly<Record<string, string | undefined>>;
  readonly spawn: Spawn;

  // times each git command
  readonly clock: Pick<Clock, 'schedule'>;
  readonly toRemoteURL: (repo: string) => string;

  // runs the work once every earlier work for the same repo has ended
  readonly withRepoTurn: RepoTurns;
}
