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

// git's messages are translated, so the check for a folder outside any repo reads them in English.
async function readGitPaths(root: string): Promise<readonly string[] | null> {
  const listing = Bun.spawn(
    ['git', 'ls-files', '-z', '--cached', '--others', '--exclude-standard'],
    {
      cwd: root,
      env: { ...process.env, LC_ALL: 'C' },
      stdout: 'pipe',
      stderr: 'pipe',
    },
  );

  const [stdout, stderr, exitCode] = await Promise.all([
    listing.stdout.text(),
    listing.stderr.text(),
    listing.exited,
  ]);

  if (exitCode === 0) {
    return stdout.split('\0').filter((relative) => relative !== '');
  }

  const entry = readGitEntryPath(path.resolve(root));

  // git gives this message for a broken repo too, whose ignored files must not reach the server
  if (entry === null && stderr.includes('not a git repository')) {
    return null;
  }

  const place = entry === null ? '' : ` of the repo at ${entry}`;

  throw new Error(
    `git could not list the files${place}, so nothing was sent, because boxxy can't tell which files git ignores: ${stderr.trim()}`,
  );
}
