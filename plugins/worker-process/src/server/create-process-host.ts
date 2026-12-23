import { rm } from 'node:fs/promises';
import type { ProcessBody } from '@boxxy/kit/server';
import type { Reading, StartOutcome, StartRequest, Usage, WorkerPort } from '@boxxy/model';
import {
  createWorktree,
  describeThrown,
  getWorktreePath,
  killProcessGroup,
  makeRepoTurns,
  probeFolder,
  repoNameSchema,
} from '@boxxy/worker-agent-sdk/server';
import type { GitAccess, SpawnedProcess } from '@boxxy/worker-agent-sdk/server';
import { ignoreRejection } from '@zgeoff/std';
import { z } from 'zod';
import type { ProcessHostDependencies } from './types.ts';

export interface ProcessHostConfig {
  readonly root: string;

  // every process the server runs, by name
  readonly processes: ReadonlyMap<string, ProcessBody>;
}

interface Running {
  // the command's, which also names its process group
  readonly pid: number;

  // true once the worker has killed the group
  killed: boolean;

  reading: Reading;
}

interface Launch {
  // true once a stop or a forget came before the launch
  stopped: boolean;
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
    spawn: dependencies.spawn,
    clock: dependencies.clock,
    toRemoteURL: dependencies.toRemoteURL,
    withRepoTurn: makeRepoTurns(),
  };

  const starts = new Map<string, Promise<StartOutcome>>();

  // each start that has not launched its command yet, which a stop keeps from launching it
  const launching = new Map<string, Launch>();
  const runs = new Map<string, Running>();

  const runAttempt = async (request: StartRequest, launch: Launch): Promise<StartOutcome> => {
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

    if (launch.stopped) {
      return { kind: 'refused', cause: 'other', reason: 'the attempt was stopped' };
    }

    // its own process group, so one kill ends every process the command started
    const child = dependencies.spawn(argv, {
      cwd: folder,
      env: body.run.env(request.try),
      detached: true,
    });

    const running: Running = {
      pid: child.pid,
      killed: false,
      reading: { kind: 'going', lastActivityAt: dependencies.clock.now(), usage: unavailable },
    };

    runs.set(request.attemptId, running);

    ignoreRejection(
      readExit(body, folder, child, running),
      "a failure becomes the attempt's failed reading",
    );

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
    const launch: Launch = { stopped: false };

    launching.set(request.attemptId, launch);

    try {
      return await runAttempt(request, launch);
    } catch (error) {
      return { kind: 'refused', cause: 'other', reason: describeThrown(error) };
    } finally {
      launching.delete(request.attemptId);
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

    stop: (attempt) => {
      const launch = launching.get(attempt.attemptId);

      if (launch !== undefined) {
        launch.stopped = true;
      }

      const running = runs.get(attempt.attemptId);

      if (running === undefined) {
        const answer = launch === undefined ? 'absent' : 'stopped';

        return Promise.resolve(answer);
      }

      removeGroup(running);
      writeEnd(running, { kind: 'failed', reason: 'the attempt was stopped', usage: unavailable });

      return Promise.resolve('stopped');
    },

    forget: async (attempt) => {
      const launch = launching.get(attempt.attemptId);

      if (launch !== undefined) {
        launch.stopped = true;
      }

      // a start still going would make the folder again after its removal
      await starts.get(attempt.attemptId);

      const running = runs.get(attempt.attemptId);
      const folder = getWorktreePath(config.root, attempt.attemptId);

      const hasFolder = await probeFolder(folder);

      if (running !== undefined) {
        removeGroup(running);
      }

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
  child: SpawnedProcess,
  running: Running,
): Promise<void> {
  try {
    const output = Promise.all([child.stdout.text(), child.stderr.text()]);

    await child.exited;

    // a process the command left behind would hold the output open
    removeGroup(running);

    const [stdout, stderr] = await output;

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
    writeEnd(running, { kind: 'failed', reason: describeThrown(error), usage: unavailable });
  }
}

// Kills the command's process group once. A second kill could reach a new group that reused the
// pid after the first one ended.
function removeGroup(running: Running): void {
  if (running.killed) {
    return;
  }

  running.killed = true;

  killProcessGroup(running.pid);
}

// The first end stays, so a stopped attempt never turns `done`.
function writeEnd(running: Running, reading: Reading): void {
  if (running.reading.kind === 'going') {
    running.reading = reading;
  }
}
