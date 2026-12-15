import type { ErrorFamily } from '@boxxy/contract';
import type { Bundler } from '@boxxy/model';
import { runContractCLI } from '@zgeoff/orpc-cli';
import type { CLIIO, ExitCode } from '@zgeoff/orpc-cli';
import { runLocalBuild } from '../local/run-local-build.ts';
import { runLocalCheck } from '../local/run-local-check.ts';
import type { BoxxyClient, LocalCommands, SourceFiles, StreamCommands } from '../types.ts';
import { buildCLIConfig } from './build-cli-config.ts';
import { formatTryLines } from './format-try-lines.ts';
import { parseDeclaredError } from './parse-declared-error.ts';
import { runWatch } from './run-watch.ts';

export interface CLIDependencies {
  readonly argv: readonly string[];
  readonly version: string;
  readonly client: BoxxyClient;
  readonly io: CLIIO;

  // reads the deployment's manifest, so only `build` and `check` call it
  readonly createBundler: () => Promise<Bundler>;
  readonly readWorkingTree: () => Promise<SourceFiles>;

  // a signal that aborts when the person presses Ctrl-C; only `item watch` asks for one
  readonly createInterruptSignal: () => AbortSignal;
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
  let tryLines: string | null = null;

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

  // `try get` prints the try as JSON lines, so the CLI keeps what the call answers and prints those
  // lines in place of the generated command's one line. Leave human output to the formatter.
  const isHuman = dependencies.argv.includes('--human');

  const readTry = async (...args: Parameters<BoxxyClient['try']['get']>) => {
    const got = await dependencies.client.try.get(...args);

    tryLines = formatTryLines(got);

    return got;
  };

  const tryClient = new Proxy(dependencies.client.try, {
    get: (target, name, receiver): unknown =>
      name === 'get' && !isHuman ? readTry : Reflect.get(target, name, receiver),
  });

  const client = new Proxy(dependencies.client, {
    get: (target, name, receiver): unknown =>
      name === 'try' ? tryClient : Reflect.get(target, name, receiver),
  });

  // `item watch` prints each event as it arrives, so the CLI prints nothing more for its result.
  let isStreamed = false;

  const streams: StreamCommands = {
    runWatch: (context) => {
      isStreamed = true;

      return runWatch(context, {
        isHuman,
        writeLine: (line) => {
          dependencies.io.writeStdout(`${line}\n`);
        },
        createInterruptSignal: dependencies.createInterruptSignal,
      });
    },
  };

  const writeStdout = (text: string): void => {
    if (isStreamed) {
      return;
    }

    const printed = tryLines === null ? text : `${tryLines}\n`;

    dependencies.io.writeStdout(printed);
  };

  const writeStderr = (text: string): void => {
    const declared = parseDeclaredError(text);
    const line = declared === null ? text : `${JSON.stringify({ error: declared })}\n`;

    family = declared?.family ?? null;

    dependencies.io.writeStderr(line);
  };

  const exitCode = await runContractCLI({
    ...buildCLIConfig(local, streams),
    version: dependencies.version,
    argv: toCommandArgv(dependencies.argv),
    client,
    io: { ...dependencies.io, writeStdout, writeStderr },
  });

  if (family !== null) {
    return familyExitCodes[family];
  }

  return hasFaults ? 1 : exitCode;
}

// `boxxy try` files a try. The generator refuses a word that is both a command and a group, so
// `try.file` keeps its generated `try file`, and `boxxy try` runs it.
function toCommandArgv(argv: readonly string[]): readonly string[] {
  const [first, second] = argv;

  return first === 'try' && second !== 'get' && second !== 'file'
    ? ['try', 'file', ...argv.slice(1)]
    : argv;
}
