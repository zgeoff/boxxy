import { expect, onTestFinished, spyOn, test } from 'bun:test';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import type { HostedAttempt, Reading, WorkerPort } from '@boxxy/model';
import { waitFor } from '@zgeoff/testing';
import { createFakeClock } from '@zgeoff/testing/clock';
import { createTempDir } from '@zgeoff/testing/fs';
import {
  createGitCommit,
  createGitRepo,
  readGitEnv,
  readGitHead,
  runGit,
} from '@zgeoff/testing/git';
import invariant from 'tiny-invariant';
import { buildMockSessionError } from '../test-utils/build-mock-session-error.ts';
import { buildMockSessionResult } from '../test-utils/build-mock-session-result.ts';
import { buildMockStartRequest } from '../test-utils/build-mock-start-request.ts';
import { buildStubQuery } from '../test-utils/build-stub-query.ts';
import type { QueryScript } from '../test-utils/build-stub-query.ts';
import { startSpawn } from '../test-utils/start-spawn.ts';
import { getSessionRecordPath } from './get-session-record-path.ts';
import { getSkillsPluginPath } from './get-skills-plugin-path.ts';
import { getWorktreePath } from './get-worktree-path.ts';
import { workerAgentSdk } from './worker-agent-sdk.ts';

interface CutShort {
  readonly command: string;
  readonly script: string;
}

function setupTest() {
  const work = createTempDir('worker-agent-sdk');
  const root = path.join(work.path, 'root');
  const gitEnv = readGitEnv(work.path);

  const remotes = new Map<string, string>();

  // the first words of each subprocess the plug-in started
  const spawned: string[] = [];
  const clock = createFakeClock({ startMs: 1000 });

  const config = {
    root,
    agents: {
      builder: {
        env: { ANTHROPIC_API_KEY: 'sk-invented-builder-key' },
        tools: ['Read', 'Edit', 'Write'],
      },
      'live-check': {
        env: { PROD_TOKEN: 'invented-prod-token' },
        tools: ['Read'],
        steps: ['verify'],
        repos: ['acme/widgets'],
      },
    },
  };

  return {
    root,
    gitEnv,
    remotes,
    spawned,

    // `cutShort` names a git command and the shell script that runs in its place, with git's words
    // as its arguments
    buildWorker: (scripts: readonly QueryScript[], cutShort: CutShort | null = null) => {
      const stub = buildStubQuery(scripts);

      const plugin = workerAgentSdk(config, {
        runQuery: stub.runQuery,
        clock,
        gitEnv,
        spawn: (argv, options) => {
          spawned.push(argv.slice(0, 2).join(' '));

          const words =
            cutShort !== null && argv.slice(1).join(' ').startsWith(cutShort.command)
              ? ['sh', '-c', cutShort.script, 'sh', ...argv]
              : argv;

          return startSpawn(words, options);
        },
        toRemoteURL: (repo) => remotes.get(repo) ?? path.join(work.path, 'missing', repo),
      });

      const port = plugin.hosts['agent-session'];

      invariant(port, 'the plug-in hosts agent-session');

      return { plugin, port, calls: stub.calls };
    },
    readEnd: (port: WorkerPort, attempt: HostedAttempt): Promise<Reading> =>
      waitFor(async () => {
        const reading = await port.read(attempt);

        invariant(reading.kind !== 'going', 'the query is still going');

        return reading;
      }),
  };
}

test("it runs the query in a worktree at the default branch's head and reads its structured output as the step's outcome", async () => {
  const ctx = setupTest();

  const widgets = await createGitRepo(ctx.gitEnv, [
    { message: 'start', files: { 'README.md': 'widgets' } },
  ]);

  const [startCommit] = widgets.commits;

  invariant(startCommit !== undefined, 'the repo has a commit');

  ctx.remotes.set('acme/widgets', widgets.path);

  const worker = ctx.buildWorker([
    {
      messages: [
        { type: 'assistant' },
        buildMockSessionResult({
          structured_output: { result: { outcome: 'opened', value: { number: 7 } } },
          total_cost_usd: 0.42,
          modelUsage: {
            'claude-sonnet-4-5': {
              inputTokens: 1200,
              outputTokens: 300,
              cacheReadInputTokens: 5000,
              cacheCreationInputTokens: 800,
            },
          },
        }),
      ],
    },
  ]);

  const started = await worker.port.start(buildMockStartRequest({ attemptId: 'at_1' }));

  invariant(started.kind === 'started' && started.session !== null, 'the start was refused');

  const reading = await ctx.readEnd(worker.port, { attemptId: 'at_1', session: started.session });
  const head = await readGitHead(getWorktreePath(ctx.root, 'at_1'), ctx.gitEnv);

  expect(started).toStrictEqual({
    kind: 'started',
    session: expect.any(String),
    recorded: { repo: 'acme/widgets', startCommit, sessionId: started.session, modelUsage: '{}' },
  });

  expect(reading).toStrictEqual({
    kind: 'done',
    outcome: 'opened',
    value: { number: 7 },
    usage: {
      kind: 'reported',
      models: [
        {
          provider: 'anthropic',
          model: 'claude-sonnet-4-5',
          inputTokens: 7000,
          outputTokens: 300,
          cacheReadInputTokens: 5000,
          cacheWriteInputTokens: 800,
        },
      ],
      cost: { usd: 0.42, basis: 'list-price' },
    },
  });

  expect(worker.calls).toStrictEqual([
    {
      prompt: 'Build Fix the parser from {"spec":"Fix the parser"}.',
      options: {
        cwd: getWorktreePath(ctx.root, 'at_1'),
        model: 'claude-sonnet-4-5',
        effort: 'high',
        tools: ['Read', 'Edit'],
        allowedTools: ['Read', 'Edit'],
        permissionMode: 'dontAsk',
        plugins: [{ type: 'local', path: getSkillsPluginPath(ctx.root, 'at_1') }],
        settingSources: [],
        strictMcpConfig: true,
        env: { ANTHROPIC_API_KEY: 'sk-invented-builder-key' },
        outputFormat: {
          type: 'json_schema',
          schema: {
            type: 'object',
            properties: { result: { type: 'object' } },
            required: ['result'],
          },
        },
        abortController: expect.any(AbortController),
        sessionId: started.session,
      },
    },
  ]);

  expect(head).toBe(startCommit);
});

test('it reads a result that says the account hit its usage limit as not-now', async () => {
  const ctx = setupTest();

  const worker = ctx.buildWorker([
    {
      messages: [
        buildMockSessionResult({ is_error: true, result: "You've hit your limit · resets 5pm" }),
      ],
    },
  ]);

  const request = buildMockStartRequest({ context: { item: 'bx-1', title: 'Fix', fields: {} } });

  const started = await worker.port.start(request);

  invariant(started.kind === 'started', 'the start was refused');

  const reading = await ctx.readEnd(worker.port, { attemptId: 'at_1', session: started.session });

  expect(reading).toStrictEqual({
    kind: 'not-now',
    reason: "usage limit: You've hit your limit · resets 5pm",
    usage: expect.objectContaining({ kind: 'reported' }),
  });
});

test('it keeps a not-now reading when the query throws after its result', async () => {
  const ctx = setupTest();

  const worker = ctx.buildWorker([
    {
      messages: [
        buildMockSessionResult({ is_error: true, result: "You've hit your limit · resets 5pm" }),
      ],
      throwsAfter: 'Claude Code process exited with code 1',
    },
  ]);

  const request = buildMockStartRequest({ context: { item: 'bx-1', title: 'Fix', fields: {} } });

  const started = await worker.port.start(request);

  invariant(started.kind === 'started', 'the start was refused');

  const reading = await ctx.readEnd(worker.port, { attemptId: 'at_1', session: started.session });

  expect(reading).toMatchObject({ kind: 'not-now' });
});

test('it fails the attempt when the query throws a value with no string form', async () => {
  const ctx = setupTest();
  const worker = ctx.buildWorker([{ messages: [], throwsNoStringForm: true }]);

  await worker.port.start(
    buildMockStartRequest({ context: { item: 'bx-1', title: 'Fix', fields: {} } }),
  );

  const reading = await ctx.readEnd(worker.port, { attemptId: 'at_1', session: null });

  expect(reading).toStrictEqual({
    kind: 'failed',
    reason: 'a thrown value with no string form',
    usage: { kind: 'unavailable' },
  });
});

test("it resumes a continued session in that session's worktree and reports only the new totals", async () => {
  const ctx = setupTest();

  const worker = ctx.buildWorker([
    {
      messages: [
        buildMockSessionResult({
          total_cost_usd: 0.5,
          modelUsage: {
            'claude-sonnet-4-5': {
              inputTokens: 1000,
              outputTokens: 200,
              cacheReadInputTokens: 0,
              cacheCreationInputTokens: 0,
            },
          },
        }),
      ],
    },
    {
      messages: [
        buildMockSessionResult({
          total_cost_usd: 0.75,
          modelUsage: {
            'claude-sonnet-4-5': {
              inputTokens: 1600,
              outputTokens: 250,
              cacheReadInputTokens: 0,
              cacheCreationInputTokens: 0,
            },
          },
        }),
      ],
    },
  ]);

  const noRepo = { item: 'bx-1', title: 'Fix', fields: {} };

  const first = await worker.port.start(
    buildMockStartRequest({ attemptId: 'at_1', context: noRepo }),
  );

  invariant(first.kind === 'started', 'the first start was refused');

  const firstAttempt = { attemptId: 'at_1', session: first.session };

  await ctx.readEnd(worker.port, firstAttempt);

  const second = await worker.port.start(
    buildMockStartRequest({ attemptId: 'at_2', context: noRepo, continues: firstAttempt }),
  );

  const reading = await ctx.readEnd(worker.port, { attemptId: 'at_2', session: first.session });

  expect(reading).toMatchObject({
    usage: {
      kind: 'reported',
      models: [{ model: 'claude-sonnet-4-5', inputTokens: 600, outputTokens: 50 }],
      cost: { usd: 0.25, basis: 'list-price' },
    },
  });

  expect({ second, options: worker.calls[1]?.options }).toMatchObject({
    second: { kind: 'started', session: first.session },
    options: { cwd: getWorktreePath(ctx.root, 'at_1'), resume: first.session },
  });
});

test('it keeps the totals a session had spent when a later result of it reports zeroed totals', async () => {
  const ctx = setupTest();

  const spent = {
    'claude-sonnet-4-5': {
      inputTokens: 1000,
      outputTokens: 200,
      cacheReadInputTokens: 0,
      cacheCreationInputTokens: 0,
    },
  };

  const worker = ctx.buildWorker([
    { messages: [buildMockSessionResult({ total_cost_usd: 0.5, modelUsage: spent })] },
    { messages: [buildMockSessionError({ total_cost_usd: 0, modelUsage: {} })] },
    {
      messages: [
        buildMockSessionResult({
          total_cost_usd: 0.75,
          modelUsage: {
            'claude-sonnet-4-5': {
              inputTokens: 1600,
              outputTokens: 250,
              cacheReadInputTokens: 0,
              cacheCreationInputTokens: 0,
            },
          },
        }),
      ],
    },
  ]);

  const noRepo = { item: 'bx-1', title: 'Fix', fields: {} };

  const first = await worker.port.start(
    buildMockStartRequest({ attemptId: 'at_1', context: noRepo }),
  );

  invariant(first.kind === 'started', 'the first start was refused');

  await ctx.readEnd(worker.port, { attemptId: 'at_1', session: first.session });

  for (const [attemptId, continued] of [
    ['at_2', 'at_1'],
    ['at_3', 'at_2'],
  ] as const) {
    await worker.port.start(
      buildMockStartRequest({
        attemptId,
        context: noRepo,
        continues: { attemptId: continued, session: first.session },
      }),
    );

    await ctx.readEnd(worker.port, { attemptId, session: first.session });
  }

  const reading = await worker.port.read({ attemptId: 'at_3', session: first.session });

  expect(reading).toMatchObject({
    usage: {
      kind: 'reported',
      models: [{ model: 'claude-sonnet-4-5', inputTokens: 600, outputTokens: 50 }],
      cost: { usd: 0.25, basis: 'list-price' },
    },
  });
});

test('it resumes the session of an attempt that the usage limit cut short, in its worktree', async () => {
  const ctx = setupTest();

  const worker = ctx.buildWorker([
    {
      messages: [
        buildMockSessionResult({
          is_error: true,
          result: "You've hit your limit · resets 5pm",
        }),
      ],
    },
    { messages: [buildMockSessionResult()] },
  ]);

  const noRepo = { item: 'bx-1', title: 'Fix', fields: {} };

  const first = await worker.port.start(
    buildMockStartRequest({ attemptId: 'at_1', context: noRepo }),
  );

  invariant(first.kind === 'started', 'the first start was refused');

  await ctx.readEnd(worker.port, { attemptId: 'at_1', session: first.session });

  const second = await worker.port.start(
    buildMockStartRequest({
      attemptId: 'at_2',
      context: noRepo,
      continues: { attemptId: 'at_1', session: first.session },
    }),
  );

  expect({ second, options: worker.calls[1]?.options }).toMatchObject({
    second: { kind: 'started', session: first.session, recorded: { sessionId: first.session } },
    options: { cwd: getWorktreePath(ctx.root, 'at_1'), resume: first.session },
  });
});

test('it resumes the first session of a chain in its worktree when a continue continues a continue', async () => {
  const ctx = setupTest();

  const worker = ctx.buildWorker([
    { messages: [buildMockSessionResult()] },
    { messages: [buildMockSessionResult()] },
    { messages: [buildMockSessionResult()] },
  ]);

  const noRepo = { item: 'bx-1', title: 'Fix', fields: {} };

  const first = await worker.port.start(
    buildMockStartRequest({ attemptId: 'at_1', context: noRepo }),
  );

  invariant(first.kind === 'started', 'the first start was refused');

  await ctx.readEnd(worker.port, { attemptId: 'at_1', session: first.session });

  await worker.port.start(
    buildMockStartRequest({
      attemptId: 'at_2',
      context: noRepo,
      continues: { attemptId: 'at_1', session: first.session },
    }),
  );

  await ctx.readEnd(worker.port, { attemptId: 'at_2', session: first.session });

  const third = await worker.port.start(
    buildMockStartRequest({
      attemptId: 'at_3',
      context: noRepo,
      continues: { attemptId: 'at_2', session: first.session },
    }),
  );

  expect({ third, options: worker.calls[2]?.options }).toMatchObject({
    third: { kind: 'started', session: first.session, recorded: { sessionId: first.session } },
    options: { cwd: getWorktreePath(ctx.root, 'at_1'), resume: first.session },
  });
});

test("it starts fresh when the run's repo differs from the repo of the session it continues", async () => {
  const ctx = setupTest();

  const widgets = await createGitRepo(ctx.gitEnv, [
    { message: 'start', files: { 'README.md': 'widgets' } },
  ]);

  const [startCommit] = widgets.commits;

  invariant(startCommit !== undefined, 'the repo has a commit');

  ctx.remotes.set('acme/widgets', widgets.path);

  const worker = ctx.buildWorker([
    { messages: [buildMockSessionResult()] },
    { messages: [buildMockSessionResult()] },
  ]);

  const first = await worker.port.start(
    buildMockStartRequest({
      attemptId: 'at_1',
      context: { item: 'bx-1', title: 'Fix', fields: {} },
    }),
  );

  invariant(first.kind === 'started', 'the first start was refused');

  await ctx.readEnd(worker.port, { attemptId: 'at_1', session: first.session });

  const second = await worker.port.start(
    buildMockStartRequest({
      attemptId: 'at_2',
      continues: { attemptId: 'at_1', session: first.session },
    }),
  );

  invariant(second.kind === 'started', 'the second start was refused');

  expect({
    newSession: second.session !== first.session,
    recorded: second.recorded,
    cwd: worker.calls[1]?.options.cwd,
  }).toStrictEqual({
    newSession: true,
    recorded: {
      repo: 'acme/widgets',
      startCommit,
      sessionId: expect.any(String),
      modelUsage: '{}',
      fresh: 'true',
    },
    cwd: getWorktreePath(ctx.root, 'at_2'),
  });
});

test('it starts fresh, and records so, when the session the run continues is not on this host', async () => {
  const ctx = setupTest();
  const worker = ctx.buildWorker([{ messages: [buildMockSessionResult()] }]);

  const started = await worker.port.start(
    buildMockStartRequest({
      attemptId: 'at_2',
      context: { item: 'bx-1', title: 'Fix', fields: {} },
      continues: { attemptId: 'at_1', session: '0b6f9a3e-1d2c-4e5f-8a7b-9c0d1e2f3a4b' },
    }),
  );

  invariant(started.kind === 'started' && started.session !== null, 'the start was refused');

  expect({
    newSession: started.session !== '0b6f9a3e-1d2c-4e5f-8a7b-9c0d1e2f3a4b',
    recorded: started.recorded,
  }).toStrictEqual({
    newSession: true,
    recorded: { sessionId: started.session, modelUsage: '{}', fresh: 'true' },
  });
});

test("it starts each run at the head of the remote's current default branch", async () => {
  const ctx = setupTest();

  const widgets = await createGitRepo(ctx.gitEnv, [
    { message: 'start', files: { 'README.md': 'widgets' } },
    { message: 'later', files: { 'README.md': 'widgets, later' } },
  ]);

  const [trunkCommit, mainCommit] = widgets.commits;

  invariant(trunkCommit !== undefined && mainCommit !== undefined, 'the repo has two commits');

  ctx.remotes.set('acme/widgets', widgets.path);

  const worker = ctx.buildWorker([
    { messages: [buildMockSessionResult()] },
    { messages: [buildMockSessionResult()] },
  ]);

  const first = await worker.port.start(buildMockStartRequest({ attemptId: 'at_1' }));

  await runGit(widgets.path, ctx.gitEnv, ['branch', 'trunk', trunkCommit]);
  await runGit(widgets.path, ctx.gitEnv, ['symbolic-ref', 'HEAD', 'refs/heads/trunk']);

  const second = await worker.port.start(buildMockStartRequest({ attemptId: 'at_2' }));

  expect({ first, second }).toMatchObject({
    first: { recorded: { startCommit: mainCommit } },
    second: { recorded: { startCommit: trunkCommit } },
  });
});

test("it shows a later attempt the remote's branches as they are now, and no stale local branch", async () => {
  const ctx = setupTest();

  const widgets = await createGitRepo(ctx.gitEnv, [
    { message: 'start', files: { 'README.md': 'widgets' } },
  ]);

  ctx.remotes.set('acme/widgets', widgets.path);

  const worker = ctx.buildWorker([
    { messages: [buildMockSessionResult()] },
    { messages: [buildMockSessionResult()] },
  ]);

  await worker.port.start(buildMockStartRequest({ attemptId: 'at_1' }));

  const later = await createGitCommit(widgets.path, ctx.gitEnv, { 'README.md': 'widgets, later' });

  await worker.port.start(buildMockStartRequest({ attemptId: 'at_2' }));

  const worktree = getWorktreePath(ctx.root, 'at_2');

  const remoteMain = await runGit(worktree, ctx.gitEnv, ['rev-parse', 'origin/main']);
  const localBranches = await runGit(worktree, ctx.gitEnv, ['for-each-ref', 'refs/heads']);

  expect({ remoteMain: remoteMain.trim(), localBranches }).toStrictEqual({
    remoteMain: later,
    localBranches: '',
  });
});

test("it lets the agent push a branch from its worktree to the repo's remote", async () => {
  const ctx = setupTest();

  const widgets = await createGitRepo(ctx.gitEnv, [
    { message: 'start', files: { 'README.md': 'widgets' } },
  ]);

  ctx.remotes.set('acme/widgets', widgets.path);

  const worker = ctx.buildWorker([{ messages: [buildMockSessionResult()] }]);

  await worker.port.start(buildMockStartRequest({ attemptId: 'at_1' }));

  await runGit(getWorktreePath(ctx.root, 'at_1'), ctx.gitEnv, [
    'push',
    '--quiet',
    'origin',
    'HEAD:refs/heads/fix-parser',
  ]);

  const pushed = await runGit(widgets.path, ctx.gitEnv, ['rev-parse', 'refs/heads/fix-parser']);

  const [startCommit] = widgets.commits;

  invariant(startCommit !== undefined, 'the repo has a commit');

  expect(pushed.trim()).toBe(startCommit);
});

test('it starts a rerun at the commit the past run recorded', async () => {
  const ctx = setupTest();

  const widgets = await createGitRepo(ctx.gitEnv, [
    { message: 'start', files: { 'README.md': 'widgets' } },
    { message: 'later', files: { 'README.md': 'widgets, later' } },
  ]);

  const [startCommit] = widgets.commits;

  invariant(startCommit !== undefined, 'the repo has a first commit');

  ctx.remotes.set('acme/widgets', widgets.path);

  const worker = ctx.buildWorker([{ messages: [buildMockSessionResult()] }]);

  await worker.port.start(buildMockStartRequest({ rerun: { startCommit } }));

  const head = await readGitHead(getWorktreePath(ctx.root, 'at_1'), ctx.gitEnv);

  expect(head).toBe(startCommit);
});

test('it refuses a run in a repo its agent does not list, with the reason agent out of scope', async () => {
  const ctx = setupTest();
  const worker = ctx.buildWorker([]);

  const request = buildMockStartRequest({
    step: 'verify',
    settings: {
      agent: 'live-check',
      model: 'claude-sonnet-4-5',
      effort: 'high',
      prompt: 'prompts/build.md',
      tools: ['Read'],
      skills: [],
    },
    context: { item: 'bx-1', title: 'Fix', fields: { repo: 'acme/gadgets' } },
  });

  const started = await worker.port.start(request);

  expect(started).toStrictEqual({ kind: 'refused', cause: 'other', reason: 'agent out of scope' });
});

test.each([
  {
    case: 'a repo outside the mirrors folder',
    fields: { repo: '../outside' },
    pluginSettings: null,
  },
  {
    case: 'a skills pin that is a branch name',
    fields: {},
    pluginSettings: { skills: { source: 'acme/skills', ref: 'main' } },
  },
])('it refuses $case before it touches the disk', async (row) => {
  const ctx = setupTest();
  const worker = ctx.buildWorker([]);

  const started = await worker.port.start(
    buildMockStartRequest({
      context: { item: 'bx-1', title: 'Fix', fields: row.fields },
      pluginSettings: row.pluginSettings,
    }),
  );

  expect({ kind: started.kind, root: existsSync(ctx.root) }).toStrictEqual({
    kind: 'refused',
    root: false,
  });
});

test('it refuses a start whose tools its agent entry no longer allows, and runs no query', async () => {
  const ctx = setupTest();
  const worker = ctx.buildWorker([]);

  const started = await worker.port.start(
    buildMockStartRequest({
      context: { item: 'bx-1', title: 'Fix', fields: {} },
      settings: {
        agent: 'builder',
        model: 'claude-sonnet-4-5',
        effort: 'high',
        prompt: 'prompts/build.md',
        tools: ['Read', 'Bash'],
        skills: [],
      },
    }),
  );

  expect({ started, calls: worker.calls }).toStrictEqual({
    started: { kind: 'refused', cause: 'other', reason: 'agent out of scope' },
    calls: [],
  });
});

test("it copies each skill the recipe names from the skills source at the deployment's pin", async () => {
  const ctx = setupTest();

  const skills = await createGitRepo(ctx.gitEnv, [
    { message: 'pinned', files: { 'skills/review/SKILL.md': 'Review the change.' } },
    { message: 'later', files: { 'skills/review/SKILL.md': 'Review it later.' } },
  ]);

  const [ref] = skills.commits;

  invariant(ref !== undefined, 'the skills source has a first commit');

  ctx.remotes.set('acme/skills', skills.path);

  const worker = ctx.buildWorker([{ messages: [buildMockSessionResult()] }]);

  await worker.port.start(
    buildMockStartRequest({
      context: { item: 'bx-1', title: 'Fix', fields: {} },
      settings: {
        agent: 'builder',
        model: 'claude-sonnet-4-5',
        effort: 'high',
        prompt: 'prompts/build.md',
        tools: ['Read'],
        skills: ['review'],
      },
      pluginSettings: { skills: { source: 'acme/skills', ref } },
    }),
  );

  const skillsPlugin = getSkillsPluginPath(ctx.root, 'at_1');
  const skill = readFileSync(path.join(skillsPlugin, 'skills', 'review', 'SKILL.md'), 'utf8');

  expect(skill).toBe('Review the change.');
});

test('it checks a skills source out again after a checkout that was cut short', async () => {
  const ctx = setupTest();

  const skills = await createGitRepo(ctx.gitEnv, [
    { message: 'pinned', files: { 'skills/review/SKILL.md': 'Review the change.' } },
  ]);

  const [ref] = skills.commits;

  invariant(ref !== undefined, 'the skills source has a commit');

  ctx.remotes.set('acme/skills', skills.path);

  const buildRequest = (attemptId: string) =>
    buildMockStartRequest({
      attemptId,
      context: { item: 'bx-1', title: 'Fix', fields: {} },
      settings: {
        agent: 'builder',
        model: 'claude-sonnet-4-5',
        effort: 'high',
        prompt: 'prompts/build.md',
        tools: ['Read'],
        skills: ['review'],
      },
      pluginSettings: { skills: { source: 'acme/skills', ref } },
    });

  // git makes the folder and its locked record, and dies with part of a file written
  const dying = ctx.buildWorker([], {
    command: 'worktree add',
    script:
      'for folder; do case "$folder" in *.partial) partial="$folder";; esac; done; "$@" && git worktree lock --reason initializing "$partial" && printf Review > "$partial/skills/review/SKILL.md"; kill -9 $$',
  });

  await dying.port.start(buildRequest('at_1'));

  // the server after a restart
  const restarted = ctx.buildWorker([{ messages: [buildMockSessionResult()] }]);

  const started = await restarted.port.start(buildRequest('at_2'));

  const skillsPlugin = getSkillsPluginPath(ctx.root, 'at_2');
  const skill = readFileSync(path.join(skillsPlugin, 'skills', 'review', 'SKILL.md'), 'utf8');

  expect({ started, skill }).toStrictEqual({
    started: {
      kind: 'started',
      session: expect.any(String),
      recorded: { sessionId: expect.any(String), modelUsage: '{}' },
    },
    skill: 'Review the change.',
  });
});

test.each([
  { moment: 'before it has its remote', command: 'remote add', script: 'kill -9 $$' },
  {
    moment: 'in its first fetch',
    command: 'fetch',
    script:
      'mkdir -p refs/remotes/origin && touch refs/remotes/origin/main.lock refs/remotes/origin/master.lock; kill -9 $$',
  },
])('it makes a mirror again after git died $moment', async (row) => {
  const ctx = setupTest();

  const widgets = await createGitRepo(ctx.gitEnv, [
    { message: 'start', files: { 'README.md': 'widgets' } },
  ]);

  const [startCommit] = widgets.commits;

  invariant(startCommit !== undefined, 'the repo has a commit');

  ctx.remotes.set('acme/widgets', widgets.path);

  const dying = ctx.buildWorker([], { command: row.command, script: row.script });

  await dying.port.start(buildMockStartRequest({ attemptId: 'at_1' }));

  // the server after a restart
  const restarted = ctx.buildWorker([{ messages: [buildMockSessionResult()] }]);

  const started = await restarted.port.start(buildMockStartRequest({ attemptId: 'at_2' }));

  expect(started).toStrictEqual({
    kind: 'started',
    session: expect.any(String),
    recorded: {
      repo: 'acme/widgets',
      startCommit,
      sessionId: expect.any(String),
      modelUsage: '{}',
    },
  });
});

test("it puts a try's id in the agent's environment and its prompt", async () => {
  const ctx = setupTest();
  const worker = ctx.buildWorker([{ messages: [buildMockSessionResult()] }]);

  await worker.port.start(
    buildMockStartRequest({
      context: { item: 'bx-1', title: 'Fix', fields: {} },
      try: { id: 'try_4' },
    }),
  );

  expect(worker.calls[0]).toMatchObject({
    prompt:
      'Build Fix from {"spec":"Fix the parser"}.\n\nThis run is on the try try_4. Push only to branches under try/try_4/, and open each pull request as a draft labelled try.',
    options: { env: { ANTHROPIC_API_KEY: 'sk-invented-builder-key', BOXXY_TRY: 'try_4' } },
  });
});

test('it starts nothing for a second start under the same attempt id', async () => {
  const ctx = setupTest();
  const worker = ctx.buildWorker([{ messages: [buildMockSessionResult()] }]);
  const request = buildMockStartRequest({ context: { item: 'bx-1', title: 'Fix', fields: {} } });

  const first = await worker.port.start(request);
  const second = await worker.port.start(request);

  expect({ second, calls: worker.calls.length }).toStrictEqual({ second: first, calls: 1 });
});

test('it aborts a stopped query, which then reads failed', async () => {
  const ctx = setupTest();
  const worker = ctx.buildWorker([{ messages: [{ type: 'assistant' }], holdsUntilAbort: true }]);

  const started = await worker.port.start(
    buildMockStartRequest({ context: { item: 'bx-1', title: 'Fix', fields: {} } }),
  );

  invariant(started.kind === 'started', 'the start was refused');

  const attempt = { attemptId: 'at_1', session: started.session };

  const stopped = await worker.port.stop(attempt);
  const reading = await ctx.readEnd(worker.port, attempt);

  expect(stopped).toBe('stopped');

  expect(reading).toStrictEqual({
    kind: 'failed',
    reason: 'the attempt was stopped',
    usage: { kind: 'unavailable' },
  });
});

test("it removes a forgotten attempt's worktree and session record, and reads the attempt as gone", async () => {
  const ctx = setupTest();
  const worker = ctx.buildWorker([{ messages: [buildMockSessionResult()] }]);

  const started = await worker.port.start(
    buildMockStartRequest({ context: { item: 'bx-1', title: 'Fix', fields: {} } }),
  );

  invariant(started.kind === 'started', 'the start was refused');

  const attempt = { attemptId: 'at_1', session: started.session };

  await ctx.readEnd(worker.port, attempt);

  const forgotten = await worker.port.forget(attempt);
  const reading = await worker.port.read(attempt);
  const again = await worker.port.forget(attempt);

  expect(forgotten).toBe('forgotten');

  expect({
    worktree: existsSync(getWorktreePath(ctx.root, 'at_1')),
    sessionRecord: existsSync(getSessionRecordPath(ctx.root, started.session ?? '')),
    reading,
    again,
  }).toStrictEqual({
    worktree: false,
    sessionRecord: false,
    reading: { kind: 'gone' },
    again: 'absent',
  });
});

test('it leaves no session record behind a start it refused for a missing skill', async () => {
  const ctx = setupTest();

  const skills = await createGitRepo(ctx.gitEnv, [
    { message: 'pinned', files: { 'skills/review/SKILL.md': 'Review the change.' } },
  ]);

  const [ref] = skills.commits;

  invariant(ref !== undefined, 'the skills source has a first commit');

  ctx.remotes.set('acme/skills', skills.path);

  const worker = ctx.buildWorker([]);

  const started = await worker.port.start(
    buildMockStartRequest({
      context: { item: 'bx-1', title: 'Fix', fields: {} },
      settings: {
        agent: 'builder',
        model: 'claude-sonnet-4-5',
        effort: 'high',
        prompt: 'prompts/build.md',
        tools: ['Read'],
        skills: ['deploy'],
      },
      pluginSettings: { skills: { source: 'acme/skills', ref } },
    }),
  );

  await worker.port.forget({ attemptId: 'at_1', session: null });

  const sessions = path.join(ctx.root, 'sessions');

  expect({
    started: started.kind,
    sessionRecords: existsSync(sessions) ? readdirSync(sessions) : [],
    worktree: existsSync(getWorktreePath(ctx.root, 'at_1')),
    skillsPlugin: existsSync(getSkillsPluginPath(ctx.root, 'at_1')),
  }).toStrictEqual({
    started: 'refused',
    sessionRecords: [],
    worktree: false,
    skillsPlugin: false,
  });
});

test('it reads an attempt it never started as gone, and stops it as absent', async () => {
  const ctx = setupTest();
  const worker = ctx.buildWorker([]);
  const attempt = { attemptId: 'at_7', session: null };

  const reading = await worker.port.read(attempt);
  const stopped = await worker.port.stop(attempt);

  expect({ reading, stopped }).toStrictEqual({ reading: { kind: 'gone' }, stopped: 'absent' });
});

test("it keeps an agent's secret out of every start answer, reading and stderr line", async () => {
  const ctx = setupTest();
  const stderr = spyOn(process.stderr, 'write');

  onTestFinished(() => {
    stderr.mockRestore();
  });

  const consoleError = spyOn(console, 'error');

  onTestFinished(() => {
    consoleError.mockRestore();
  });

  const worker = ctx.buildWorker([
    { messages: [buildMockSessionResult()] },
    {
      messages: [buildMockSessionError({ errors: ['auth failed for sk-invented-builder-key'] })],
    },
    {
      messages: [
        buildMockSessionResult({ is_error: true, result: 'bad key sk-invented-builder-key' }),
      ],
    },
    {
      messages: [],
      throwsAfter: 'the process exited with ANTHROPIC_API_KEY=sk-invented-builder-key',
    },
  ]);

  const noRepo = { item: 'bx-1', title: 'Fix', fields: {} };

  const answers = [
    await worker.port.start(buildMockStartRequest({ attemptId: 'at_1', context: noRepo })),
    await worker.port.start(buildMockStartRequest({ attemptId: 'at_2', context: noRepo })),
    await worker.port.start(buildMockStartRequest({ attemptId: 'at_3', context: noRepo })),
    await worker.port.start(buildMockStartRequest({ attemptId: 'at_4', context: noRepo })),
    await worker.port.start(buildMockStartRequest({ attemptId: 'at_5' })),
    await ctx.readEnd(worker.port, { attemptId: 'at_1', session: null }),
    await ctx.readEnd(worker.port, { attemptId: 'at_2', session: null }),
    await ctx.readEnd(worker.port, { attemptId: 'at_3', session: null }),
    await ctx.readEnd(worker.port, { attemptId: 'at_4', session: null }),
  ];

  const written = JSON.stringify([answers, stderr.mock.calls, consoleError.mock.calls]);

  expect(written).not.toContain('sk-invented-builder-key');
});

test("it refuses a recipe that asks for a tool its agent entry lacks, at the version's put", () => {
  const ctx = setupTest();
  const worker = ctx.buildWorker([]);

  const recipe = {
    step: 'build',
    worker: 'agent-session',
    settings: {
      agent: 'builder',
      model: 'claude-sonnet-4-5',
      effort: 'high',
      prompt: 'prompts/build.md',
      tools: ['Read', 'Bash'],
      skills: [],
    },
  };

  expect(worker.plugin.refuseRecipe(recipe)).toBe("the tool Bash is outside agent builder's tools");
});

test('it starts git through the spawn it is given', async () => {
  const ctx = setupTest();

  const widgets = await createGitRepo(ctx.gitEnv, [
    { message: 'start', files: { 'README.md': 'widgets' } },
  ]);

  ctx.remotes.set('acme/widgets', widgets.path);

  const worker = ctx.buildWorker([
    {
      messages: [
        buildMockSessionResult({
          structured_output: { result: { outcome: 'opened', value: { number: 7 } } },
        }),
      ],
    },
  ]);

  const started = await worker.port.start(buildMockStartRequest({ attemptId: 'at_1' }));

  invariant(started.kind === 'started' && started.session !== null, 'the start was refused');

  await ctx.readEnd(worker.port, { attemptId: 'at_1', session: started.session });

  expect(ctx.spawned).toContain('git fetch');
});

test('it runs no query, and keeps no session record, for an attempt stopped while it starts', async () => {
  const ctx = setupTest();
  const worker = ctx.buildWorker([{ messages: [buildMockSessionResult()] }]);

  const starting = worker.port.start(
    buildMockStartRequest({
      attemptId: 'at_1',
      context: { item: 'bx-1', title: 'Fix', fields: {} },
    }),
  );

  const stopped = await worker.port.stop({ attemptId: 'at_1', session: null });
  const started = await starting;

  expect({ stopped, started, calls: worker.calls }).toStrictEqual({
    stopped: 'stopped',
    started: { kind: 'refused', cause: 'other', reason: 'the attempt was stopped' },
    calls: [],
  });

  const records = path.dirname(getSessionRecordPath(ctx.root, 'any'));

  expect(readdirSync(records)).toStrictEqual([]);
});

test('it leaves no folder behind an attempt forgotten while it starts', async () => {
  const ctx = setupTest();
  const worker = ctx.buildWorker([{ messages: [buildMockSessionResult()] }]);

  const starting = worker.port.start(
    buildMockStartRequest({
      attemptId: 'at_1',
      context: { item: 'bx-1', title: 'Fix', fields: {} },
    }),
  );

  await worker.port.forget({ attemptId: 'at_1', session: null });

  await starting;

  expect({
    calls: worker.calls,
    isKept: existsSync(getWorktreePath(ctx.root, 'at_1')),
  }).toStrictEqual({ calls: [], isKept: false });
});
