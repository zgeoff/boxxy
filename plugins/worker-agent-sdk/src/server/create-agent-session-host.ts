import { randomUUID } from 'node:crypto';
import { rm } from 'node:fs/promises';
import type { Options } from '@anthropic-ai/claude-agent-sdk';
import type { Reading, StartOutcome, StartRequest, WorkerPort } from '@boxxy/model';
import { ignoreRejection, isRecord } from '@zgeoff/std';
import invariant from 'tiny-invariant';
import { match } from 'ts-pattern';
import { agentSession } from '../agent-session.ts';
import { pluginSettingsSchema } from '../plugin-settings-schema.ts';
import { buildQueryOptions } from './build-query-options.ts';
import { buildRedactedText } from './build-redacted-text.ts';
import { createSkillsPlugin } from './create-skills-plugin.ts';
import { createWorktree } from './create-worktree.ts';
import { describeThrown } from './describe-thrown.ts';
import { getSessionRecordPath } from './get-session-record-path.ts';
import { getSkillsPluginPath } from './get-skills-plugin-path.ts';
import { getWorktreePath } from './get-worktree-path.ts';
import { isBehindTotals } from './is-behind-totals.ts';
import { makeRepoTurns } from './make-repo-turns.ts';
import { pickResultReading } from './pick-result-reading.ts';
import { pickStartRefusal } from './pick-start-refusal.ts';
import { probeFolder } from './probe-folder.ts';
import { readSessionRecord } from './read-session-record.ts';
import { renderAgentPrompt } from './render-agent-prompt.ts';
import type {
  GitAccess,
  HostDependencies,
  SessionRecord,
  SessionResult,
  SessionTotals,
  WorkerAgentSdkConfig,
} from './types.ts';
import { writeSessionRecord } from './write-session-record.ts';

type RunState =
  | { readonly kind: 'going'; readonly lastActivityAtMs: number }
  | { readonly kind: 'ended'; readonly result: SessionResult }
  | { readonly kind: 'threw'; readonly reason: string }
  | { readonly kind: 'stopped' };

interface AttemptRun {
  readonly abortController: AbortController;

  // what the session had spent when the attempt started
  readonly before: SessionTotals;

  // the values of the agent's environment, which no reading's reason may hold
  readonly envValues: readonly string[];
}

interface Launch {
  // true once a stop or a forget came before the launch
  stopped: boolean;
}

interface AttemptSession {
  readonly id: string;
  readonly folder: string;
  readonly record: SessionRecord;
  readonly resumed: boolean;
}

const emptyTotals: SessionTotals = { models: {}, costUSD: 0 };

// The `agent-session` worker's port. It keeps each running query in memory, so after a restart
// every attempt reads `gone`; the worktrees and session records stay on disk under `root`.
export function createAgentSessionHost(
  config: WorkerAgentSdkConfig,
  dependencies: HostDependencies,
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

  // each start that has not launched its query yet, which a stop keeps from launching it
  const launching = new Map<string, Launch>();
  const runs = new Map<string, AttemptRun>();
  const states = new Map<string, RunState>();

  // A query that ends after its attempt was forgotten leaves no state behind, and a result stays
  // the attempt's end even when the query throws after it, as on the process's exit.
  const writeState = (attemptID: string, state: RunState): void => {
    if (runs.has(attemptID) && states.get(attemptID)?.kind !== 'ended') {
      states.set(attemptID, state);
    }
  };

  // Resumes the session the run continues in that session's worktree, so the agent finds the files
  // it left, when this host still has the record and the worktree and the run's repo is the
  // session's. Otherwise starts a fresh one.
  const createSession = async (
    request: StartRequest,
    repo: string | null,
  ): Promise<AttemptSession> => {
    const continued = request.continues;

    if (continued !== null && continued.session !== null) {
      const record = await readSessionRecord(config.root, continued.session);

      if (record !== null && record.repo === repo) {
        const folder = getWorktreePath(config.root, record.worktreeAttemptID);

        const hasFolder = await probeFolder(folder);

        if (hasFolder) {
          return { id: continued.session, folder, record, resumed: true };
        }
      }
    }

    const id = randomUUID();
    const folder = getWorktreePath(config.root, request.attemptId);

    const startCommit = await createWorktree(git, {
      folder,
      repo,
      startCommit: request.rerun?.['startCommit'] ?? null,
    });

    const record: SessionRecord = {
      worktreeAttemptID: request.attemptId,
      repo,
      startCommit,
      totals: emptyTotals,
    };

    await writeSessionRecord(config.root, id, record);

    return { id, folder, record, resumed: false };
  };

  const runQueryToEnd = async (
    attemptID: string,
    session: AttemptSession,
    prompt: string,
    options: Options,
  ): Promise<void> => {
    try {
      for await (const message of dependencies.runQuery({ prompt, options })) {
        if (message.type === 'result') {
          if (runs.has(attemptID) && !isBehindTotals(message, session.record.totals)) {
            await writeSessionRecord(config.root, session.id, {
              ...session.record,
              totals: { models: message.modelUsage, costUSD: message.total_cost_usd },
            });
          }

          writeState(attemptID, { kind: 'ended', result: message });
        } else {
          writeState(attemptID, { kind: 'going', lastActivityAtMs: dependencies.clock.now() });
        }
      }

      if (states.get(attemptID)?.kind === 'going') {
        writeState(attemptID, { kind: 'threw', reason: 'the agent session ended with no result' });
      }
    } catch (error) {
      const aborted = options.abortController?.signal.aborted === true;

      const state: RunState = aborted
        ? { kind: 'stopped' }
        : { kind: 'threw', reason: describeThrown(error) };

      writeState(attemptID, state);
    }
  };

  const runAttempt = async (request: StartRequest, launch: Launch): Promise<StartOutcome> => {
    const settings = agentSession.settings.parse(request.settings);
    const pluginSettings = pluginSettingsSchema.parse(request.pluginSettings);
    const agent = config.agents[settings.agent];
    const repo = request.context.fields['repo'] ?? null;

    const refusal = pickStartRefusal({
      agentName: settings.agent,
      agent,
      step: request.step,
      repo,
      tools: settings.tools,
      requireListed: config.requireListed ?? [],
      skills: settings.skills,
      hasSkillsSource: pluginSettings !== null,
    });

    if (refusal !== null) {
      return { kind: 'refused', cause: 'other', reason: refusal };
    }

    invariant(agent, 'the start refusal checks the agent');
    invariant(isRecord(request.outcomes), "dispatch passes the step's outcomes as a JSON Schema");

    const template = request.files[settings.prompt];

    invariant(template !== undefined, "the version holds each file a recipe's settings name");

    const skillsPlugin = getSkillsPluginPath(config.root, request.attemptId);

    // Before the session, so a start refused for a missing skill writes no session record, which a
    // forget without the session could not find.
    await createSkillsPlugin(git, {
      folder: skillsPlugin,
      skills: settings.skills,
      source: pluginSettings?.skills ?? null,
    });

    const session = await createSession(request, repo);

    if (launch.stopped) {
      if (!session.resumed) {
        await rm(getSessionRecordPath(config.root, session.id), { force: true });
      }

      return { kind: 'refused', cause: 'other', reason: 'the attempt was stopped' };
    }

    const abortController = new AbortController();

    const options = buildQueryOptions({
      folder: session.folder,
      skillsPlugin,
      settings,
      agent,
      outcomes: request.outcomes,
      session: { kind: session.resumed ? 'resume' : 'fresh', id: session.id },
      tryID: request.try?.id ?? null,
      abortController,
    });

    runs.set(request.attemptId, {
      abortController,
      before: session.record.totals,
      envValues: Object.values(agent.env),
    });

    states.set(request.attemptId, { kind: 'going', lastActivityAtMs: dependencies.clock.now() });

    ignoreRejection(
      runQueryToEnd(request.attemptId, session, renderAgentPrompt(template, request), options),
      "a failure becomes the attempt's state, which the next read reports",
    );

    return {
      kind: 'started',
      session: session.id,
      recorded: {
        ...(session.record.repo === null ? {} : { repo: session.record.repo }),
        ...(session.record.startCommit === null ? {} : { startCommit: session.record.startCommit }),
        sessionId: session.id,
        modelUsage: JSON.stringify(session.record.totals.models),
        ...(request.continues !== null && !session.resumed ? { fresh: 'true' } : {}),
      },
    };
  };

  // A start that throws, such as on a failed clone, refuses the attempt with the thrown message.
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

    read: (attempt) => {
      const run = runs.get(attempt.attemptId);
      const state = states.get(attempt.attemptId);

      if (run === undefined || state === undefined) {
        return Promise.resolve({ kind: 'gone' });
      }

      const reading = match(state)
        .returnType<Reading>()
        .with({ kind: 'going' }, (going) => ({
          kind: 'going',
          lastActivityAt: going.lastActivityAtMs,
          usage: { kind: 'unavailable' },
        }))
        .with({ kind: 'ended' }, (ended) => pickResultReading(ended.result, run.before))
        .with({ kind: 'threw' }, (threw) => ({
          kind: 'failed',
          reason: threw.reason,
          usage: { kind: 'unavailable' },
        }))
        .with({ kind: 'stopped' }, () => ({
          kind: 'failed',
          reason: 'the attempt was stopped',
          usage: { kind: 'unavailable' },
        }))
        .exhaustive();

      const redacted: Reading =
        reading.kind === 'failed'
          ? { ...reading, reason: buildRedactedText(reading.reason, run.envValues) }
          : reading;

      return Promise.resolve(redacted);
    },

    stop: (attempt) => {
      const launch = launching.get(attempt.attemptId);

      if (launch !== undefined) {
        launch.stopped = true;
      }

      const run = runs.get(attempt.attemptId);

      if (run === undefined) {
        const answer = launch === undefined ? 'absent' : 'stopped';

        return Promise.resolve(answer);
      }

      run.abortController.abort();

      return Promise.resolve('stopped');
    },

    forget: async (attempt) => {
      const launch = launching.get(attempt.attemptId);

      if (launch !== undefined) {
        launch.stopped = true;
      }

      // a start still going would make the folder again after its removal
      await starts.get(attempt.attemptId);

      const run = runs.get(attempt.attemptId);
      const folder = getWorktreePath(config.root, attempt.attemptId);

      const hasFolder = await probeFolder(folder);

      const recordPath =
        attempt.session === null ? null : getSessionRecordPath(config.root, attempt.session);

      const hasRecord = recordPath === null ? false : await Bun.file(recordPath).exists();

      run?.abortController.abort();
      runs.delete(attempt.attemptId);
      states.delete(attempt.attemptId);
      starts.delete(attempt.attemptId);

      await rm(folder, { recursive: true, force: true });

      await rm(getSkillsPluginPath(config.root, attempt.attemptId), {
        recursive: true,
        force: true,
      });

      if (recordPath !== null) {
        await rm(recordPath, { force: true });
      }

      return run !== undefined || hasFolder || hasRecord ? 'forgotten' : 'absent';
    },
  };
}
