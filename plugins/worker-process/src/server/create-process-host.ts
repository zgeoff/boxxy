import { rm } from 'node:fs/promises';
import type { ProcessBody } from '@boxxy/kit/server';
import type { Reading, StartOutcome, StartRequest, Usage, WorkerPort } from '@boxxy/model';
import {
  createWorktree,
  getWorktreePath,
  makeRepoTurns,
  probeFolder,
  repoNameSchema,
} from '@boxxy/worker-agent-sdk/server';
import type { GitAccess } from '@boxxy/worker-agent-sdk/server';
import { z } from 'zod';
import type { ProcessHostDependencies } from './types.ts';

export interface ProcessHostConfig {
  readonly root: string;

  // every process the server runs, by name
  readonly processes: ReadonlyMap<string, ProcessBody>;
}

interface Running {
  readonly kill: () => void;
  reading: Reading;
}

const unavailable: Usage = { kind: 'unavailable' };

// The `proc` worker's port. It keeps each running command in memory, so after a restart every
// attempt reads `gone`; the worktrees stay on disk under `root` until `forget`.
export function createProcessHost(
  config: ProcessHostConfig,
  dependencies: ProcessHostDependencies,
): WorkerPort {
  const git: GitAccess = {
    root: config.root,
    env: dependencies.gitEnv,
    toRemoteURL: dependencies.toRemoteURL,
    withRepoTurn: makeRepoTurns(),
  };

  const starts = new Map<string, Promise<StartOutcome>>();
  const runs = new Map<string, Running>();

  const runAttempt = async (request: StartRequest): Promise<StartOutcome> => {
    const body = request.function === null ? undefined : config.processes.get(request.function);
    const repo = request.context.fields['repo'] ?? null;

    if (body === undefined) {
      return {
        kind: 'refused',
        cause: 'other',
        reason: `the server hosts no process ${String(request.function)}`,
      };
    }

    if (repo !== null && !repoNameSchema.safeParse(repo).success) {
      return {
        kind: 'refused',
        cause: 'other',
        reason: `the repo ${repo} is not an owner/name pair`,
      };
    }

    const settings = await body.process.settings.parseAsync(request.settings);

    // the engine stored the input that the step's schema output, so a transform must not run twice
    const input = z.record(z.string(), z.unknown()).parse(request.input);
    const argv = body.run.command(input, settings);
    const folder = getWorktreePath(config.root, request.attemptId);

    const startCommit = await createWorktree(git, {
      folder,
      repo,
      startCommit: request.rerun?.['startCommit'] ?? null,
    });

    const child = Bun.spawn([...argv], {
      cwd: folder,
      env: { ...body.run.env(request.try) },
      stdin: 'ignore',
      stdout: 'pipe',
      stderr: 'pipe',
    });

    const running: Running = {
      kill: () => {
        child.kill('SIGKILL');
      },
      reading: { kind: 'going', lastActivityAt: dependencies.clock.now(), usage: unavailable },
    };

    runs.set(request.attemptId, running);
    void readExit(body, folder, child, running);

    return {
      kind: 'started',
      session: request.attemptId,
      recorded: {
        ...(repo === null ? {} : { repo }),
        ...(startCommit === null ? {} : { startCommit }),
      },
    };
  };

  // A start that throws, such as on a failed clone or a command that isn't found, refuses the
  // attempt with the thrown message.
  const runStart = async (request: StartRequest): Promise<StartOutcome> => {
    try {
      return await runAttempt(request);
    } catch (error) {
      return { kind: 'refused', cause: 'other', reason: readMessage(error) };
    }
  };

  return {
    start: (request) => {
      const known = starts.get(request.attemptId);

      if (known !== undefined) {
        return known;
      }

      const started = runStart(request);

      starts.set(request.attemptId, started);

      return started;
    },

    read: (attempt) => Promise.resolve(runs.get(attempt.attemptId)?.reading ?? { kind: 'gone' }),

    // The reading turns `failed` at once, so a child of the command that keeps its output open
    // can't hold the attempt `going`.
    stop: (attempt) => {
      const running = runs.get(attempt.attemptId);

      if (running === undefined) {
        return Promise.resolve('absent');
      }

      running.kill();

      writeEnd(running, { kind: 'failed', reason: 'the attempt was stopped', usage: unavailable });

      return Promise.resolve('stopped');
    },

    forget: async (attempt) => {
      const running = runs.get(attempt.attemptId);
      const folder = getWorktreePath(config.root, attempt.attemptId);

      const hasFolder = await probeFolder(folder);

      running?.kill();
      runs.delete(attempt.attemptId);
      starts.delete(attempt.attemptId);

      await rm(folder, { recursive: true, force: true });

      return running !== undefined || hasFolder ? 'forgotten' : 'absent';
    },
  };
}

// Waits for the command to exit, then reads its outcome. A command that a signal ended, or an
// outcome that throws, fails the attempt.
async function readExit(
  body: ProcessBody,
  folder: string,
  child: Bun.Subprocess<'ignore', 'pipe', 'pipe'>,
  running: Running,
): Promise<void> {
  try {
    const [stdout, stderr] = await Promise.all([
      child.stdout.text(),
      child.stderr.text(),
      child.exited,
    ]);

    if (running.reading.kind !== 'going') {
      return;
    }

    const code = child.exitCode;

    if (code === null) {
      writeEnd(running, {
        kind: 'failed',
        reason: `the command ended on the signal ${String(child.signalCode)}`,
        usage: unavailable,
      });

      return;
    }

    const ended = await body.run.outcome(folder, { code, stdout, stderr });

    writeEnd(running, {
      kind: 'done',
      outcome: ended.result.outcome,
      value: ended.result.value,
      usage: ended.usage ?? unavailable,
    });
  } catch (error) {
    writeEnd(running, { kind: 'failed', reason: readMessage(error), usage: unavailable });
  }
}

// The first end stays, so a stopped attempt never turns `done`.
function writeEnd(running: Running, reading: Reading): void {
  if (running.reading.kind === 'going') {
    running.reading = reading;
  }
}

function readMessage(error: unknown): string {
  return Error.isError(error) ? error.message : String(error);
}
