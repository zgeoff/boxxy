import { readFile } from 'node:fs/promises';
import { createGitRunner } from '@boxxy/git-subprocess';
import type { TestServer, TestServerOptions } from '@boxxy/server/test-utils/create-test-server';
import { createTestServer } from '@boxxy/server/test-utils/create-test-server';
import { makeBrokerSend } from '@boxxy/server/test-utils/make-broker-send';
import { runCLI } from '../cli/run-cli.ts';
import type { CLIDeps, CLIResult } from '../types.ts';

const runGit = createGitRunner(process.env);

interface RunInput {
  readonly stdin?: string;
  readonly env?: Readonly<Record<string, string | undefined>>;

  // `session`: the run is a session's, so the broker sends each of its requests to the worker
  // listener, an owner procedure's too
  readonly from?: 'session';
}

export interface TestCLI {
  readonly server: TestServer;

  // the milliseconds the CLI asked to sleep, in order; the sleeps return at once
  readonly slept: readonly number[];

  // each text the CLI printed before its command answered, in order; a run's result holds them
  // too, ahead of its own stdout
  readonly printed: readonly string[];
  readonly run: (argv: readonly string[], input?: RunInput) => Promise<CLIResult>;
}

// The CLI wired to the real server on the memory store, behind the broker routing.
export async function createTestCLI(options: TestServerOptions = {}): Promise<TestCLI> {
  const server = await createTestServer(options);

  const slept: number[] = [];
  const printed: string[] = [];
  const send = makeBrokerSend(server);
  const sendFromSession = makeBrokerSend(server, 'session');

  return {
    server,
    slept,
    printed,
    run: async (argv, input = {}) => {
      const start = printed.length;

      const deps: CLIDeps = {
        env: { BOXXY_URL: 'http://boxxy.test', ...input.env },
        send: input.from === 'session' ? sendFromSession : send,
        readStdin: () => Promise.resolve(input.stdin ?? ''),
        readFile: (path) => readFile(path, 'utf8'),
        runGit,
        sleep: (durationMs) => {
          slept.push(durationMs);

          return Promise.resolve();
        },
        now: () => Date.parse('2026-11-01T09:00:00Z'),
        writeStdout: (text) => {
          printed.push(text);

          return Promise.resolve();
        },
      };

      const result = await runCLI(deps, argv);

      return { ...result, stdout: printed.slice(start).join('') + result.stdout };
    },
  };
}
