import type { contract } from '@boxxy/contract';
import type { CommandResult, ContractCLIOptions } from '@zgeoff/orpc-cli';

// The client the contract generates, which calls the server.
export type BoxxyClient = ContractCLIOptions<typeof contract>['client'];

// A deployment's source files, path to bytes.
export type SourceFiles = ReadonlyMap<string, Uint8Array>;

// The work a command does on the working tree before it prints anything or calls the server.
export interface LocalCommands {
  readonly runBuild: () => Promise<CommandResult>;
  readonly runCheck: () => Promise<CommandResult>;

  // the working tree's files as text, path to text, as `plan` and `draft put` send them
  readonly readFiles: () => Promise<Readonly<Record<string, string>>>;

  // prints these JSON lines in place of the command's one line of JSON
  readonly keepTryLines: (lines: string) => void;
}
