import type { Plugin } from '@boxxy/kit';
import { hostFunction } from '@boxxy/kit/server';
import type { FunctionBody } from '@boxxy/kit/server';
import type { WorkerPort } from '@boxxy/model';
import type { Clock } from '@zgeoff/std';
import { githubPlugin } from '../github-plugin.ts';
import { mergeJob } from '../merge-job.ts';
import { removeTryWrites } from './end-try/remove-try-writes.ts';
import { createGithubPort } from './github-port/create-github-port.ts';
import { runMergeJob } from './merge-job/run-merge-job.ts';

// The server install resolves each secret while it parses its configuration, so the plug-in gets
// the App's private key as a plain value.
export interface GithubConfig {
  readonly app: {
    readonly id: number;

    // the App's private key, in PEM
    readonly privateKey: string;
  };

  // the repos the merge job may write to, as `owner/name`
  readonly repos: readonly string[];
  readonly fetch: typeof globalThis.fetch;
}

// The shape the server takes from a plug-in's server entry.
export interface GithubServerPlugin {
  readonly plugin: Plugin;
  readonly hosts: Readonly<Record<string, WorkerPort>>;
  readonly functions: Readonly<Record<string, FunctionBody>>;
  readonly endTry: (tryID: string) => Promise<void>;
}

export interface GithubDependencies {
  readonly clock: Clock;
}

// The clock mints the App's JWT and times the merge job's waits; the server install passes it.
export function github(config: GithubConfig, dependencies: GithubDependencies): GithubServerPlugin {
  const port = createGithubPort({
    app: config.app,
    repos: config.repos,
    fetch: config.fetch,
    nowMs: () => dependencies.clock.now(),
  });

  return {
    plugin: githubPlugin,
    hosts: {},
    functions: {
      'merge-job': hostFunction(mergeJob, (input, context) =>
        runMergeJob({ port, repos: config.repos, clock: dependencies.clock }, input, context),
      ),
    },
    endTry: (tryID) => removeTryWrites(port, tryID),
  };
}
