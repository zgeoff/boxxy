import type { ProcessBody } from '@boxxy/kit/server';
import type { Spawn } from '@boxxy/worker-agent-sdk/server';
import type { Clock } from '@zgeoff/std';

// the server install's configuration for worker-process
export interface WorkerProcessConfig {
  // The worktrees and the repos' mirrors live under this folder. Give it a folder no other plug-in
  // uses, because each plug-in queues its own fetches into a mirror.
  readonly root: string;

  // every process the server runs, from each tool plug-in's `/server` entry
  readonly processes: readonly ProcessBody[];
}

// what the server install passes to the plug-in; the remote URL defaults to GitHub
export type WorkerProcessDependencies = Pick<
  ProcessHostDependencies,
  'clock' | 'spawn' | 'gitEnv'
> &
  Partial<Pick<ProcessHostDependencies, 'toRemoteURL'>>;

export interface ProcessHostDependencies {
  readonly clock: Clock;

  // starts git and each command
  readonly spawn: Spawn;

  // the environment git runs in, with the server's own git credentials
  readonly gitEnv: Readonly<Record<string, string | undefined>>;

  // the URL git clones a repo from, such as `acme/widgets`
  readonly toRemoteURL: (repo: string) => string;
}
