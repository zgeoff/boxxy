import path from 'node:path';
import type {
  EvaluatorHost,
  EvaluatorLoad,
  EvaluatorProcess,
  EvaluatorReply,
  EvaluatorRequest,
} from '@boxxy/engine';
import type { Clock } from '@zgeoff/std';
import { childMessageSchema } from './child-message-schema.ts';
import { loadLimitMs, requestLimitMs } from './constants.ts';
import type { ParentMessage } from './parent-message-schema.ts';

// the paths of the command that runs an evaluator
export interface EvaluatorCommandPaths {
  // the Bun runtime the evaluator runs on
  readonly runtime: string;

  // the evaluator's entry file, which imports the versions module, zod and `@zgeoff/std`
  readonly entry: string;
}

// how long an evaluator may take before the host kills it
export interface EvaluatorLimits {
  // to start and load its bundle, and to answer a check
  readonly loadMs: number;

  // to answer any other request
  readonly requestMs: number;
}

export interface SubprocessHostOptions {
  readonly clock: Clock;

  // Returns the argv before `[runtime, entry]`, such as a `bwrap` call; the host calls it per spawn.
  // The command must keep its IPC file descriptor and environment, and end its child when killed.
  readonly commandPrefix?: (paths: EvaluatorCommandPaths) => readonly string[];

  // Left out, an evaluator gets 2000 ms to load and 100 ms per request. For a local install whose
  // tests run on a loaded host, where a cold evaluator can pass those limits.
  readonly limits?: EvaluatorLimits;
}

const defaultLimits: EvaluatorLimits = { loadMs: loadLimitMs, requestMs: requestLimitMs };

// Starts each evaluator as a child process with an empty environment, which gets only its bundle
// and each request over its IPC channel. An evaluator answers one request at a time.
export function createSubprocessHost(options: SubprocessHostOptions): EvaluatorHost {
  return {
    start: (load) => createEvaluatorProcess(load, options, options.limits ?? defaultLimits),
  };
}

// how an evaluator's start ended: ready, or with the reply that fails the request waiting on it
type Readiness =
  | { readonly kind: 'ready' }
  | { readonly kind: 'failed'; readonly reply: EvaluatorReply };

interface ChildEvaluator {
  readonly ready: Promise<Readiness>;
  readonly ask: (request: EvaluatorRequest, limitMs: number) => Promise<EvaluatorReply>;
  readonly kill: () => void;
  readonly hasExited: () => boolean;
}

const stoppedReply: EvaluatorReply = { kind: 'load-failed', message: 'the evaluator was stopped' };

function createEvaluatorProcess(
  load: EvaluatorLoad,
  options: SubprocessHostOptions,
  limits: EvaluatorLimits,
): EvaluatorProcess {
  let child: ChildEvaluator | null = null;
  let isStopped = false;
  let queue: Promise<void> = Promise.resolve();

  const send = async (request: EvaluatorRequest): Promise<EvaluatorReply> => {
    if (isStopped) {
      return stoppedReply;
    }

    // An evaluator that crashed is replaced as one that timed out is. The child is kept while it
    // starts, so a stop kills it.
    const current =
      child === null || child.hasExited()
        ? createChildEvaluator(load, options, limits.loadMs)
        : child;

    child = current;

    const readiness = await current.ready;

    if (isStopped) {
      return stoppedReply;
    }

    if (readiness.kind === 'failed') {
      current.kill();

      child = null;

      return readiness.reply;
    }

    // A check loads the deployment for the first time, so it gets a load's limit.
    const limitMs = request.kind === 'check' ? limits.loadMs : limits.requestMs;

    const reply = await current.ask(request, limitMs);

    if (reply.kind === 'timed-out') {
      current.kill();

      child = null;
    }

    return reply;
  };

  return {
    request: async (request) => {
      const previous = queue;
      const turn = Promise.withResolvers<void>();

      queue = turn.promise;

      await previous;

      try {
        return await send(request);
      } finally {
        turn.resolve();
      }
    },
    stop: () => {
      isStopped = true;
      child?.kill();
      child = null;
    },
  };
}

const evaluatorEntry = path.join(import.meta.dir, 'run-evaluator.ts');

function createChildEvaluator(
  load: EvaluatorLoad,
  options: SubprocessHostOptions,
  loadMs: number,
): ChildEvaluator {
  const paths: EvaluatorCommandPaths = { runtime: process.execPath, entry: evaluatorEntry };
  const prefix = options.commandPrefix?.(paths) ?? [];
  const ready = Promise.withResolvers<Readiness>();

  let pending: { readonly id: number; readonly settle: (reply: EvaluatorReply) => void } | null =
    null;

  let nextID = 1;

  const settle = (reply: EvaluatorReply): void => {
    pending?.settle(reply);
    pending = null;
  };

  const subprocess = spawnCommand([...prefix, paths.runtime, paths.entry], {
    env: {},
    stdin: 'ignore',
    stdout: 'ignore',
    stderr: 'inherit',
    serialization: 'advanced',
    ipc: (raw) => {
      const message = childMessageSchema.parse(raw);

      if (message.kind === 'ready') {
        ready.resolve({ kind: 'ready' });
      } else if (message.id === pending?.id) {
        settle(message.reply);
      }
    },
    onExit: (_subprocess, exitCode, signalCode) => {
      const exited: EvaluatorReply = {
        kind: 'load-failed',
        message:
          signalCode === null
            ? `the evaluator exited with code ${exitCode}`
            : `the evaluator was ended by ${signalCode}`,
      };

      ready.resolve({ kind: 'failed', reply: exited });

      settle(exited);
    },
  });

  if (!subprocess.ok) {
    return createUnstartedEvaluator(subprocess.message);
  }

  const writeToChild = (message: ParentMessage): void => {
    subprocess.process.send(message);
  };

  const waitForReady = async (): Promise<Readiness> => {
    const cancelTimer = options.clock.schedule(() => {
      ready.resolve({ kind: 'failed', reply: { kind: 'timed-out', limitMs: loadMs } });
    }, loadMs);

    const readiness = await ready.promise;

    cancelTimer();

    return readiness;
  };

  writeToChild({ kind: 'load', load });

  return {
    ready: waitForReady(),
    ask: async (request, limitMs) => {
      const reply = Promise.withResolvers<EvaluatorReply>();
      const id = nextID;

      nextID += 1;
      pending = { id, settle: reply.resolve };

      const cancelTimer = options.clock.schedule(() => {
        settle({ kind: 'timed-out', limitMs });
      }, limitMs);

      try {
        writeToChild({ kind: 'request', id, request });
      } catch (error) {
        // a request the channel cannot send settles no other request as timed out
        cancelTimer();

        pending = null;
        throw error;
      }

      const answered = await reply.promise;

      cancelTimer();

      return answered;
    },
    kill: () => {
      subprocess.process.kill();
    },
    hasExited: () => subprocess.process.exitCode !== null || subprocess.process.signalCode !== null,
  };
}

type SpawnOptions = Parameters<typeof Bun.spawn>[1];

type Spawned =
  | { readonly ok: true; readonly process: ReturnType<typeof Bun.spawn> }
  | { readonly ok: false; readonly message: string };

// A prefix can name a command that is missing or not executable, which `Bun.spawn` throws for.
function spawnCommand(command: string[], spawnOptions: SpawnOptions): Spawned {
  try {
    return { ok: true, process: Bun.spawn(command, spawnOptions) };
  } catch (error) {
    return { ok: false, message: Error.isError(error) ? error.message : String(error) };
  }
}

// an evaluator whose command did not start: it fails the request, and the next request tries again
function createUnstartedEvaluator(message: string): ChildEvaluator {
  const reply: EvaluatorReply = {
    kind: 'load-failed',
    message: `the evaluator command did not start: ${message}`,
  };

  return {
    ready: Promise.resolve({ kind: 'failed', reply }),
    ask: () => Promise.resolve(reply),
    kill: () => {},
    hasExited: () => true,
  };
}
