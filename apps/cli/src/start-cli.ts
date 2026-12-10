import { createBunBundler } from '@boxxy/bundler-bun';
import { ORPCError, createORPCClient } from '@orpc/client';
import { RPCLink } from '@orpc/client/fetch';
import type { CLIIO, ExitCode } from '@zgeoff/orpc-cli';
import { runBoxxyCLI } from './commands/run-boxxy-cli.ts';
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
  readonly fetch: typeof fetch;
  readonly io: CLIIO;
}

// The path the server serves the contract's RPC handler under.
const rpcPath = '/rpc';

// Wires the bundler, the working tree and the server's client, and runs one command line.
export async function startCLI(options: StartCLIOptions): Promise<ExitCode> {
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
    fetch: (url, init) => options.fetch(url, init),
  });

  const client: BoxxyClient = createORPCClient(link);
  const bundler = createBunBundler({ plugins: await readPluginEntries(options.root) });

  return runBoxxyCLI({
    argv: options.argv,
    version: options.version,
    client,
    io: options.io,
    bundler,
    readWorkingTree: () => readWorkingTree(options.root),
  });
}
