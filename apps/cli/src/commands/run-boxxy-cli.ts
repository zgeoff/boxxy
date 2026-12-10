import type { ErrorFamily } from '@boxxy/contract';
import type { Bundler } from '@boxxy/model';
import { runContractCLI } from '@zgeoff/orpc-cli';
import type { CLIIO, ExitCode } from '@zgeoff/orpc-cli';
import { runLocalBuild } from '../local/run-local-build.ts';
import { runLocalCheck } from '../local/run-local-check.ts';
import type { BoxxyClient, LocalCommands, SourceFiles } from '../types.ts';
import { buildCLIConfig } from './build-cli-config.ts';
import { parseDeclaredError } from './parse-declared-error.ts';

export interface CLIDependencies {
  readonly argv: readonly string[];
  readonly version: string;
  readonly client: BoxxyClient;
  readonly io: CLIIO;

  // reads the deployment's manifest, so only `build` and `check` call it
  readonly createBundler: () => Promise<Bundler>;
  readonly readWorkingTree: () => Promise<SourceFiles>;
}

const familyExitCodes = {
  refused: 1,
  usage: 2,
  unavailable: 3,
  bug: 4,
} as const satisfies Readonly<Record<ErrorFamily, ExitCode>>;

// Runs one command line. A declared error goes to stderr as `{ "error": { code, message, next,
// family } }` and exits with its family's code, and a check that finds a fault exits with 1.
export async function runBoxxyCLI(dependencies: CLIDependencies): Promise<ExitCode> {
  let family: ErrorFamily | null = null;
  let hasFaults = false;

  const local: LocalCommands = {
    runBuild: async () => {
      const files = await dependencies.readWorkingTree();
      const bundler = await dependencies.createBundler();

      return runLocalBuild(files, bundler);
    },
    runCheck: async () => {
      const files = await dependencies.readWorkingTree();
      const bundler = await dependencies.createBundler();
      const report = await runLocalCheck(files, bundler);

      hasFaults = report.faults.length > 0;

      return { kind: 'ok', output: report };
    },
    readFiles: async () => {
      const decoder = new TextDecoder();

      const files = await dependencies.readWorkingTree();

      return Object.fromEntries([...files].map(([path, bytes]) => [path, decoder.decode(bytes)]));
    },
  };

  const writeStderr = (text: string): void => {
    const declared = parseDeclaredError(text);
    const line = declared === null ? text : `${JSON.stringify({ error: declared })}\n`;

    family = declared?.family ?? null;

    dependencies.io.writeStderr(line);
  };

  const exitCode = await runContractCLI({
    ...buildCLIConfig(local),
    version: dependencies.version,
    argv: dependencies.argv,
    client: dependencies.client,
    io: { ...dependencies.io, writeStderr },
  });

  if (family !== null) {
    return familyExitCodes[family];
  }

  return hasFaults ? 1 : exitCode;
}
