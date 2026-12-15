import type { contract } from '@boxxy/contract';
import type { CommandResult, ContractCLIOptions, ExtraCommandContext } from '@zgeoff/orpc-cli';

// The client the contract generates, which calls the server.
export type BoxxyClient = ContractCLIOptions<typeof contract>['client'];

export type TryGot = Awaited<ReturnType<BoxxyClient['try']['get']>>;

// one event of `item.watch`
export type WatchEvent =
  Awaited<ReturnType<BoxxyClient['item']['watch']>> extends AsyncIterable<infer Event>
    ? Event
    : never;

// A deployment's source files, path to bytes.
export type SourceFiles = ReadonlyMap<string, Uint8Array>;

// The work a command does on the working tree before it prints anything or calls the server.
export interface LocalCommands {
  readonly runBuild: () => Promise<CommandResult>;
  readonly runCheck: () => Promise<CommandResult>;

  // the working tree's files as text, path to text, as `plan` and `draft put` send them
  readonly readFiles: () => Promise<Readonly<Record<string, string>>>;
}

// The commands that print each line of a server stream as it arrives, in place of one result.
export interface StreamCommands {
  readonly runWatch: (context: ExtraCommandContext<typeof contract>) => Promise<CommandResult>;
}
