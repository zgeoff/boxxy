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

export interface SubprocessHostOptions {
  readonly clock: Clock;
}

// Starts each evaluator as a child process with an empty environment, which gets only its bundle
// and each request over its IPC channel. An evaluator answers one request at a time.
export function createSubprocessHost(options: SubprocessHostOptions): EvaluatorHost {
  return {
    start: (load) => createEvaluatorProcess(load, options.clock),
  };
}

interface ChildEvaluator {
  // false when the evaluator exited, or passed the load limit, before it was ready
  readonly ready: Promise<boolean>;
  readonly ask: (request: EvaluatorRequest, limitMs: number) => Promise<EvaluatorReply>;
  readonly kill: () => void;
  readonly hasExited: () => boolean;
}

const stoppedReply: EvaluatorReply = { kind: 'load-failed', message: 'the evaluator was stopped' };

function createEvaluatorProcess(load: EvaluatorLoad, clock: Clock): EvaluatorProcess {
  let child: ChildEvaluator | null = null;
  let isStopped = false;
  let queue: Promise<void> = Promise.resolve();

  const send = async (request: EvaluatorRequest): Promise<EvaluatorReply> => {
    if (isStopped) {
      return stoppedReply;
    }

    // An evaluator that crashed is replaced as one that timed out is. The child is kept while it
    // starts, so a stop kills it.
    const current = child === null || child.hasExited() ? createChildEvaluator(load, clock) : child;

    child = current;

    const isReady = await current.ready;

    if (isStopped) {
      return stoppedReply;
    }

    if (!isReady) {
      current.kill();

      child = null;

      return { kind: 'timed-out', limitMs: loadLimitMs };
    }

    // A check loads the deployment for the first time, so it gets a load's limit.
    const limitMs = request.kind === 'check' ? loadLimitMs : requestLimitMs;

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

function createChildEvaluator(load: EvaluatorLoad, clock: Clock): ChildEvaluator {
  const ready = Promise.withResolvers<boolean>();

  let pending: { readonly id: number; readonly settle: (reply: EvaluatorReply) => void } | null =
    null;

  let nextID = 1;

  const settle = (reply: EvaluatorReply): void => {
    pending?.settle(reply);
    pending = null;
  };

  const subprocess = Bun.spawn([process.execPath, evaluatorEntry], {
    env: {},
    stdin: 'ignore',
    stdout: 'ignore',
    stderr: 'inherit',
    serialization: 'advanced',
    ipc: (raw) => {
      const message = childMessageSchema.parse(raw);

      if (message.kind === 'ready') {
        ready.resolve(true);
      } else if (message.id === pending?.id) {
        settle(message.reply);
      }
    },
    onExit: (_subprocess, exitCode) => {
      ready.resolve(false);

      settle({ kind: 'load-failed', message: `the evaluator exited with code ${exitCode}` });
    },
  });

  const writeToChild = (message: ParentMessage): void => {
    subprocess.send(message);
  };

  const waitForReady = async (): Promise<boolean> => {
    const cancelTimer = clock.schedule(() => {
      ready.resolve(false);
    }, loadLimitMs);

    const isReady = await ready.promise;

    cancelTimer();

    return isReady;
  };

  writeToChild({ kind: 'load', load });

  return {
    ready: waitForReady(),
    ask: async (request, limitMs) => {
      const reply = Promise.withResolvers<EvaluatorReply>();
      const id = nextID;

      nextID += 1;
      pending = { id, settle: reply.resolve };

      const cancelTimer = clock.schedule(() => {
        settle({ kind: 'timed-out', limitMs });
      }, limitMs);

      writeToChild({ kind: 'request', id, request });

      const answered = await reply.promise;

      cancelTimer();

      return answered;
    },
    kill: () => {
      subprocess.kill();
    },
    hasExited: () => subprocess.exitCode !== null || subprocess.signalCode !== null,
  };
}
