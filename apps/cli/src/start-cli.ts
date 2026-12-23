import { realpath } from 'node:fs/promises';
import path from 'node:path';
import { createBunBundler } from '@boxxy/bundler-bun';
import { ORPCError, createORPCClient } from '@orpc/client';
import { RPCLink } from '@orpc/client/fetch';
import type { CLIIO, ExitCode } from '@zgeoff/orpc-cli';
import { runBoxxyCLI } from './commands/run-boxxy-cli.ts';
import { readGitEntryPath } from './local/read-git-entry-path.ts';
import { readPluginEntries } from './local/read-plugin-entries.ts';
import { readWorkingTree } from './local/read-working-tree.ts';
import type { BoxxyClient } from './types.ts';

export interface StartCLIOptions {
  readonly argv: readonly string[];
  readonly version: string;

  // the deployment's working tree
  readonly root: string;

  // the server's origin, such as `https://boxxy.example`; null when it is not set
  readonly serverURL: string | null;

  // the caller's token, sent to the server as a bearer token; null when it is not set
  readonly serverToken: string | null;
  readonly fetch: typeof fetch;
  readonly io: CLIIO;

  // a signal that aborts when the person presses Ctrl-C
  readonly createInterruptSignal: () => AbortSignal;
}

// The path the server serves the contract's RPC handler under.
const rpcPath = '/rpc';

// Wires the bundler, the working tree and the server's client, and runs one command line.
export function startCLI(options: StartCLIOptions): Promise<ExitCode> {
  const link = new RPCLink({
    url: rpcPath,
    origin: () => {
      if (options.serverURL === null) {
        throw new ORPCError('BAD_REQUEST', {
          message: "Set BOXXY_URL to the server's origin, such as https://boxxy.example.",
        });
      }

      return options.serverURL;
    },
    headers: () =>
      options.serverToken === null ? {} : { authorization: `Bearer ${options.serverToken}` },
    fetch: (url, init) => options.fetch(url, init),
  });

  const client: BoxxyClient = createORPCClient(link);

  return runBoxxyCLI({
    argv: options.argv,
    version: options.version,
    client,
    io: options.io,
    createBundler: async () => createBunBundler({ plugins: await readPluginEntries(options.root) }),
    readWorkingTree: () => readWorkingTree(options.root, readGitPaths),
    createInterruptSignal: options.createInterruptSignal,
  });
}

// Refuses to list the files when git can't read the repo that the root sits in, or reads a repo around
// that one, because the ignored files of a broken repo must not reach the server.
async function readGitPaths(root: string): Promise<readonly string[] | null> {
  const folder = await realpath(root);

  const entry = readGitEntryPath(folder);

  const [listing, top] = await Promise.all([
    runGit(folder, ['ls-files', '-z', '--cached', '--others', '--exclude-standard']),
    runGit(folder, ['rev-parse', '--show-toplevel']),
  ]);

  if (entry === null) {
    // git's messages are translated, so this reads them in English
    if (listing.stderr.includes('not a git repository')) {
      return null;
    }
  } else if (top.exitCode === 0 && top.stdout.trim() !== path.dirname(entry)) {
    throw new Error(
      `git can't read the repo at ${entry}, so nothing was sent, because boxxy can't tell which files git ignores`,
    );
  }

  if (listing.exitCode !== 0) {
    throw new Error(
      `git could not list the files under ${folder}, so nothing was sent, because boxxy can't tell which files git ignores: ${listing.stderr.trim()}`,
    );
  }

  return listing.stdout.split('\0').filter((relative) => relative !== '');
}

async function runGit(folder: string, args: readonly string[]) {
  const child = Bun.spawn(['git', ...args], {
    cwd: folder,
    env: { ...process.env, LC_ALL: 'C' },
    stdout: 'pipe',
    stderr: 'pipe',
  });

  const [stdout, stderr, exitCode] = await Promise.all([
    child.stdout.text(),
    child.stderr.text(),
    child.exited,
  ]);

  return { stdout, stderr, exitCode };
}
