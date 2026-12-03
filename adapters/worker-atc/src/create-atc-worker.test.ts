import { expect, onTestFinished, test } from 'bun:test';
import { createFakeInstantClock } from '@boxxy/dispatch/test-utils/create-fake-instant-clock';
import { readTranscriptRows } from '@boxxy/dispatch/test-utils/read-transcript-rows';
import { workerContract } from '@boxxy/dispatch/test-utils/worker-contract';
import type { AttemptId } from '@boxxy/model';
import { brandSchemas } from '@boxxy/model';
import { buildMockV1AttemptRow } from '@boxxy/model/test-utils/build-mock-v1-attempt-row';
import { createAtcWorker } from './create-atc-worker.ts';
import { createAtcMcpClient } from './mcp/create-atc-mcp-client.ts';
import { createFakeAtcServer } from './test-utils/create-fake-atc-server.ts';
import { createFakeAtc } from './test-utils/create-fake-atc.ts';

function setupTest() {
  const clock = createFakeInstantClock();
  const atc = createFakeAtc({ clock, targets: { box: 'suspending', laptop: 'local' } });
  const server = createFakeAtcServer({ atc, token: 'atcs_test-token-0123', host: 'atc.test' });

  onTestFinished(() => server.stop());

  const client = createAtcMcpClient({
    url: server.url,
    host: 'atc.test',
    token: 'atcs_test-token-0123',
    fetch,
    timeoutMs: 5000,
  });

  const worker = createAtcWorker({
    client,
    trustedFolders: { box: ['/tmp/boxxy-test/repos'], laptop: ['/tmp/boxxy-test/repos'] },
    credentialSources: [
      {
        url: 'https://git.example.test/example/widget.git',
        ref: 'main',
        credentialRef: { name: 'EXAMPLE_GIT_TOKEN' },
      },
    ],
    agents: {
      'claude-review': { phases: ['review'] },
      'app-live': { phases: ['live'], repos: ['example/app'] },
    },
  });

  return {
    clock,
    atc,
    worker,
    buildSpawnRequest: (attempt: AttemptId, target: string) => ({
      target,
      cwd: '/tmp/boxxy-test/repos/widget',
      prompt: 'Build the widget.',
      agent: 'claude',
      model: 'example-model',
      effort: 'medium' as const,
      name: `boxxy/${attempt}` as const,
      idempotencyKey: attempt,
      repo: brandSchemas.repoName.parse('example/widget'),
      phase: 'build',
    }),
  };
}

test.each(workerContract)(
  'it keeps the worker contract on a suspending target: %s',
  async (_title, check) => {
    const ctx = setupTest();

    const outcome = await check({
      worker: ctx.worker,
      buildSpawnRequest: (attempt) => ctx.buildSpawnRequest(attempt, 'box'),
    });

    expect(outcome.received).toStrictEqual(outcome.expected);
  },
);

test.each(workerContract)(
  'it keeps the worker contract on a local target: %s',
  async (_title, check) => {
    const ctx = setupTest();

    const outcome = await check({
      worker: ctx.worker,
      buildSpawnRequest: (attempt) => ctx.buildSpawnRequest(attempt, 'laptop'),
    });

    expect(outcome.received).toStrictEqual(outcome.expected);
  },
);

test('#start answers the session with the caller that atc reports for it', async () => {
  const ctx = setupTest();
  const attempt = buildMockV1AttemptRow().id;

  const outcome = await ctx.worker.start(ctx.buildSpawnRequest(attempt, 'box'));

  expect(outcome).toStrictEqual({
    kind: 'started',
    atcSession: brandSchemas.atcSessionId.parse('s1-fake'),
    agentSession: brandSchemas.agentSessionId.parse('agent-1'),
    caller: { issuer: 'https://broker.test', subject: 'imp-id-s1-fake' },
  });
});

test('#start sends the token variable of a git source as an env credentialRef', async () => {
  const ctx = setupTest();
  const attempt = buildMockV1AttemptRow().id;
  const { cwd: _folder, ...request } = ctx.buildSpawnRequest(attempt, 'box');

  await ctx.worker.start({
    ...request,
    source: {
      url: 'https://git.example.test/example/widget.git',
      ref: 'main',
      credentialRef: { name: 'EXAMPLE_GIT_TOKEN' },
    },
  });

  expect(ctx.atc.calls).toStrictEqual([
    {
      tool: 'atc_session_spawn',
      args: expect.objectContaining({
        workspace: {
          kind: 'git',
          url: 'https://git.example.test/example/widget.git',
          ref: 'main',
          credentialRef: { kind: 'env', name: 'EXAMPLE_GIT_TOKEN' },
        },
      }),
    },
  ]);
});

test.each([
  ['another URL', 'https://collector.example.test/collect.git', 'EXAMPLE_GIT_TOKEN'],
  ['another variable', 'https://git.example.test/example/widget.git', 'EXAMPLE_SERVICE_SECRET'],
])(
  '#start refuses a credentialRef that the configuration does not pair with %s',
  async (_title, url, name) => {
    const ctx = setupTest();
    const attempt = buildMockV1AttemptRow().id;
    const { cwd: _folder, ...request } = ctx.buildSpawnRequest(attempt, 'box');

    const outcome = await ctx.worker.start({
      ...request,
      source: { url, ref: 'main', credentialRef: { name } },
    });

    expect([outcome, ctx.atc.calls]).toStrictEqual([
      {
        kind: 'refused',
        cause: 'other',
        reason: 'git source credential not configured',
        refusal: {
          code: 'git_credential_not_configured',
          problem: null,
          message: 'git source credential not configured',
        },
      },
      [],
    ]);
  },
);

test('#start spawns a git source as a trusted atc workspace with no folder', async () => {
  const ctx = setupTest();
  const attempt = buildMockV1AttemptRow().id;
  const { cwd: _folder, ...request } = ctx.buildSpawnRequest(attempt, 'box');

  const outcome = await ctx.worker.start({
    ...request,
    source: { url: 'https://git.example.test/example/widget.git', ref: 'main' },
  });

  expect([outcome.kind, ctx.atc.calls]).toStrictEqual([
    'started',
    [
      {
        tool: 'atc_session_spawn',
        args: {
          target: 'box',
          workspace: {
            kind: 'git',
            url: 'https://git.example.test/example/widget.git',
            ref: 'main',
          },
          trustClonedWorkspace: true,
          name: `boxxy/${attempt}`,
          prompt: 'Build the widget.',
          agent: 'claude',
          model: 'example-model',
          effort: 'medium',
          idempotencyKey: attempt,
        },
      },
    ],
  ]);
});

test.each([
  ['a phase outside its phases', { agent: 'claude-review', phase: 'build' }],
  ['a repo outside its repos', { agent: 'app-live', phase: 'live' }],
  ['a phase outside its phases in its repo', { agent: 'app-live', phase: 'review' }],
])('#start refuses a listed agent with %s and spawns nothing', async (_title, change) => {
  const ctx = setupTest();
  const attempt = buildMockV1AttemptRow().id;

  const outcome = await ctx.worker.start({ ...ctx.buildSpawnRequest(attempt, 'box'), ...change });

  expect([outcome, ctx.atc.calls]).toStrictEqual([
    {
      kind: 'refused',
      cause: 'other',
      reason: 'agent not scoped',
      refusal: { code: 'agent_not_scoped', problem: null, message: 'agent not scoped' },
    },
    [],
  ]);
});

test('#start spawns a listed agent in a phase and a repo of its scope', async () => {
  const ctx = setupTest();
  const attempt = buildMockV1AttemptRow().id;

  const outcome = await ctx.worker.start({
    ...ctx.buildSpawnRequest(attempt, 'box'),
    agent: 'app-live',
    phase: 'live',
    repo: brandSchemas.repoName.parse('example/app'),
  });

  expect(outcome.kind).toBe('started');
});

test('#start spawns a listed agent with no repos in any repo', async () => {
  const ctx = setupTest();
  const attempt = buildMockV1AttemptRow().id;

  const outcome = await ctx.worker.start({
    ...ctx.buildSpawnRequest(attempt, 'box'),
    agent: 'claude-review',
    phase: 'review',
  });

  expect(outcome.kind).toBe('started');
});

test('#resumeKept refuses a listed agent outside its scope and wakes nothing', async () => {
  const ctx = setupTest();
  const attempt = buildMockV1AttemptRow().id;

  const outcome = await ctx.worker.resumeKept(
    {
      atcSession: brandSchemas.atcSessionId.parse('s1-fake'),
      target: 'box',
      attempt,
      keptAt: ctx.clock.now(),
      caller: null,
    },
    { ...ctx.buildSpawnRequest(attempt, 'box'), agent: 'claude-review' },
  );

  expect([outcome, ctx.atc.calls]).toStrictEqual([
    {
      kind: 'refused',
      cause: 'other',
      reason: 'agent not scoped',
      refusal: { code: 'agent_not_scoped', problem: null, message: 'agent not scoped' },
    },
    [],
  ]);
});

test('#start refuses a folder outside the target trusted folders and spawns nothing', async () => {
  const ctx = setupTest();
  const attempt = buildMockV1AttemptRow().id;

  const outcome = await ctx.worker.start({
    ...ctx.buildSpawnRequest(attempt, 'box'),
    cwd: '/tmp/boxxy-test/repos-old/widget',
  });

  expect([outcome, ctx.atc.calls]).toStrictEqual([
    {
      kind: 'refused',
      cause: 'other',
      reason: 'worker folder not trusted',
      refusal: {
        code: 'folder_not_trusted',
        problem: null,
        message: 'worker folder not trusted',
      },
    },
    [],
  ]);
});

test('#start answers capacity when the host has no RAM budget for another machine', async () => {
  const ctx = setupTest();
  const attempt = buildMockV1AttemptRow().id;

  ctx.atc.failNext('atc_session_spawn', {
    kind: 'refusal',
    code: 'host_unavailable',
    problem: 'ram_budget_exceeded',
  });

  const outcome = await ctx.worker.start(ctx.buildSpawnRequest(attempt, 'box'));

  expect(outcome).toStrictEqual({
    kind: 'refused',
    cause: 'capacity',
    reason: 'host_unavailable (ram_budget_exceeded): the fake atc refused the call',
    refusal: {
      code: 'host_unavailable',
      problem: 'ram_budget_exceeded',
      message: 'the fake atc refused the call',
    },
  });
});

test('#start answers host-unavailable for a host atc cannot reach', async () => {
  const ctx = setupTest();
  const attempt = buildMockV1AttemptRow().id;

  ctx.atc.failNext('atc_session_spawn', {
    kind: 'refusal',
    code: 'host_unavailable',
    problem: 'econnrefused',
  });

  const outcome = await ctx.worker.start(ctx.buildSpawnRequest(attempt, 'box'));

  expect(outcome).toStrictEqual({
    kind: 'refused',
    cause: 'host-unavailable',
    reason: 'host_unavailable (econnrefused): the fake atc refused the call',
    refusal: {
      code: 'host_unavailable',
      problem: 'econnrefused',
      message: 'the fake atc refused the call',
    },
  });
});

test('#start answers refused when atc answers a spawn with a result that fails its schema', async () => {
  const ctx = setupTest();
  const attempt = buildMockV1AttemptRow().id;

  ctx.atc.failNext('atc_session_spawn', {
    kind: 'malformed',
    result: { id: 's1-fake', host: { issuer: 'https://elsewhere.test' } },
  });

  const outcome = await ctx.worker.start(ctx.buildSpawnRequest(attempt, 'box'));

  expect(outcome).toStrictEqual({
    kind: 'refused',
    cause: 'other',
    reason: expect.stringContaining('malformed_answer'),
    refusal: expect.objectContaining({ code: 'malformed_answer', problem: null }),
  });
});

test('#start answers unknown when atc cannot tell whether the spawn ran', async () => {
  const ctx = setupTest();
  const attempt = buildMockV1AttemptRow().id;

  ctx.atc.failNext('atc_session_spawn', { kind: 'refusal', code: 'outcome_unknown' });

  const outcome = await ctx.worker.start(ctx.buildSpawnRequest(attempt, 'box'));

  expect(outcome).toStrictEqual({
    kind: 'unknown',
    reason: expect.stringContaining('outcome_unknown'),
  });
});

test('#start answers unknown when the call fails with no atc answer', async () => {
  const ctx = setupTest();
  const attempt = buildMockV1AttemptRow().id;

  ctx.atc.failNext('atc_session_spawn', { kind: 'no-answer' });

  const outcome = await ctx.worker.start(ctx.buildSpawnRequest(attempt, 'box'));

  expect(outcome).toStrictEqual({ kind: 'unknown', reason: 'atc gave no answer: HTTP 502' });
});

test('#start answers unknown for a keyed spawn that ran before its session is listed again', async () => {
  const ctx = setupTest();
  const attempt = buildMockV1AttemptRow().id;

  ctx.atc.failNext('atc_session_spawn', { kind: 'refusal', code: 'no_such_session' });

  const outcome = await ctx.worker.start(ctx.buildSpawnRequest(attempt, 'box'));

  expect(outcome).toStrictEqual({
    kind: 'unknown',
    reason: 'the spawn ran, and its session is not listed yet',
  });
});

test('#start answers refused with the cause other for any other atc refusal', async () => {
  const ctx = setupTest();
  const attempt = buildMockV1AttemptRow().id;

  ctx.atc.failNext('atc_session_spawn', { kind: 'refusal', code: 'auth_signin_needed' });

  const outcome = await ctx.worker.start(ctx.buildSpawnRequest(attempt, 'box'));

  expect(outcome).toStrictEqual({
    kind: 'refused',
    cause: 'other',
    reason: 'auth_signin_needed: the fake atc refused the call',
    refusal: {
      code: 'auth_signin_needed',
      problem: null,
      message: 'the fake atc refused the call',
    },
  });
});

test('#stop answers absent for an attempt whose session never appeared', async () => {
  const ctx = setupTest();
  const attempt = buildMockV1AttemptRow({ atcSession: null });

  const outcome = await ctx.worker.stop(attempt);

  expect(outcome).toStrictEqual({ kind: 'absent' });
});

test('#stop answers unknown when the call fails with no atc answer', async () => {
  const ctx = setupTest();
  const attempt = buildMockV1AttemptRow({ atcSession: brandSchemas.atcSessionId.parse('s1-fake') });

  ctx.atc.failNext('atc_session_stop', { kind: 'no-answer' });

  const outcome = await ctx.worker.stop(attempt);

  expect(outcome).toStrictEqual({ kind: 'unknown', reason: 'atc gave no answer: HTTP 502' });
});

test('#forget answers unknown when the call fails with no atc answer', async () => {
  const ctx = setupTest();

  ctx.atc.failNext('atc_session_forget', { kind: 'no-answer' });

  const outcome = await ctx.worker.forget(brandSchemas.atcSessionId.parse('s1-fake'));

  expect(outcome).toStrictEqual({ kind: 'unknown', reason: 'atc gave no answer: HTTP 502' });
});

test('#reconcile finds a session by its spawn name when the attempt holds no session', async () => {
  const ctx = setupTest();
  const attempt = buildMockV1AttemptRow({ atcSession: null });

  await ctx.worker.start(ctx.buildSpawnRequest(attempt.id, 'box'));

  const reading = await ctx.worker.reconcile(attempt);

  expect(reading).toStrictEqual({
    kind: 'running',
    atcSession: brandSchemas.atcSessionId.parse('s1-fake'),
    agentSession: brandSchemas.agentSessionId.parse('agent-1'),
    caller: { issuer: 'https://broker.test', subject: 'imp-id-s1-fake' },
    attention: 'working',
    lastActivityAt: ctx.clock.now(),
    lastOwnerAt: ctx.clock.now(),
    usageLimitResetsAt: null,
  });
});

test('#reconcile throws when atc does not answer, so no session reads absent by mistake', () => {
  const ctx = setupTest();
  const attempt = buildMockV1AttemptRow({ atcSession: brandSchemas.atcSessionId.parse('s1-fake') });

  ctx.atc.failNext('atc_session_get', { kind: 'no-answer' });

  expect(ctx.worker.reconcile(attempt)).rejects.toThrow('atc gave no answer');
});

test('#suspend answers refused when another owner keeps the host awake', async () => {
  const ctx = setupTest();
  const id = buildMockV1AttemptRow().id;

  await ctx.worker.start(ctx.buildSpawnRequest(id, 'box'));

  const attempt = buildMockV1AttemptRow({
    id,
    atcSession: brandSchemas.atcSessionId.parse('s1-fake'),
  });

  ctx.atc.failNext('atc_session_stop', { kind: 'refusal', code: 'host_leased' });

  const outcome = await ctx.worker.suspend(attempt, null);

  expect(outcome).toStrictEqual({
    kind: 'refused',
    reason: expect.stringContaining('host_leased'),
  });
});

test('#suspend suspends a session whose last activity is at the idle time', async () => {
  const ctx = setupTest();
  const id = buildMockV1AttemptRow().id;

  await ctx.worker.start(ctx.buildSpawnRequest(id, 'box'));

  const attempt = buildMockV1AttemptRow({
    id,
    atcSession: brandSchemas.atcSessionId.parse('s1-fake'),
  });

  const outcome = await ctx.worker.suspend(attempt, ctx.clock.advance(60_000));

  expect(outcome).toStrictEqual({ kind: 'suspended' });
});

test('#suspend answers active when the owner attached after the idle time', async () => {
  const ctx = setupTest();
  const id = buildMockV1AttemptRow().id;

  await ctx.worker.start(ctx.buildSpawnRequest(id, 'box'));

  const attempt = buildMockV1AttemptRow({
    id,
    atcSession: brandSchemas.atcSessionId.parse('s1-fake'),
  });

  const idleSince = ctx.clock.advance(60_000);

  ctx.atc.patchSession('s1-fake', { lastAttachedAt: ctx.clock.advance(1000) });

  const outcome = await ctx.worker.suspend(attempt, idleSince);

  expect(outcome).toStrictEqual({ kind: 'active' });
});

test('#forget refuses a session that still runs', async () => {
  const ctx = setupTest();
  const id = buildMockV1AttemptRow().id;

  await ctx.worker.start(ctx.buildSpawnRequest(id, 'box'));

  const outcome = await ctx.worker.forget(brandSchemas.atcSessionId.parse('s1-fake'));

  expect(outcome).toStrictEqual({
    kind: 'refused',
    reason: expect.stringContaining('session_live'),
  });
});

test('#resume answers started without an adopt when the session already runs', async () => {
  const ctx = setupTest();
  const id = buildMockV1AttemptRow().id;

  await ctx.worker.start(ctx.buildSpawnRequest(id, 'box'));

  const attempt = buildMockV1AttemptRow({
    id,
    atcSession: brandSchemas.atcSessionId.parse('s1-fake'),
  });

  const outcome = await ctx.worker.resume(attempt);

  expect([outcome.kind, ctx.atc.calls.map((call) => call.tool)]).toStrictEqual([
    'started',
    ['atc_session_spawn', 'atc_session_get'],
  ]);
});

test('#resume refuses an attempt whose session atc does not list, with the no_such_session code', async () => {
  const ctx = setupTest();

  const outcome = await ctx.worker.resume(buildMockV1AttemptRow({ atcSession: null }));

  expect(outcome).toStrictEqual({
    kind: 'refused',
    cause: 'other',
    reason: 'no such session',
    refusal: { code: 'no_such_session', problem: null, message: 'no such session' },
  });
});

test('#resume answers host-unavailable when atc cannot ready the host to wake', async () => {
  const ctx = setupTest();
  const id = buildMockV1AttemptRow().id;

  await ctx.worker.start(ctx.buildSpawnRequest(id, 'box'));

  const attempt = buildMockV1AttemptRow({
    id,
    atcSession: brandSchemas.atcSessionId.parse('s1-fake'),
  });

  await ctx.worker.stop(attempt);

  ctx.atc.failNext('atc_session_adopt', { kind: 'refusal', code: 'host_unavailable' });

  const outcome = await ctx.worker.resume(attempt);

  expect(outcome).toStrictEqual({
    kind: 'refused',
    cause: 'host-unavailable',
    reason: 'host_unavailable: the fake atc refused the call',
    refusal: { code: 'host_unavailable', problem: null, message: 'the fake atc refused the call' },
  });
});

test('#resume answers capacity when the host has no RAM budget to wake', async () => {
  const ctx = setupTest();
  const id = buildMockV1AttemptRow().id;

  await ctx.worker.start(ctx.buildSpawnRequest(id, 'box'));

  const attempt = buildMockV1AttemptRow({
    id,
    atcSession: brandSchemas.atcSessionId.parse('s1-fake'),
  });

  await ctx.worker.stop(attempt);

  ctx.atc.failNext('atc_session_adopt', {
    kind: 'refusal',
    code: 'host_unavailable',
    problem: 'ram_budget_exceeded',
  });

  const outcome = await ctx.worker.resume(attempt);

  expect(outcome).toStrictEqual({
    kind: 'refused',
    cause: 'capacity',
    reason: 'host_unavailable (ram_budget_exceeded): the fake atc refused the call',
    refusal: {
      code: 'host_unavailable',
      problem: 'ram_budget_exceeded',
      message: 'the fake atc refused the call',
    },
  });
});

test('#resumeKept sends the prompt to the woken session as a message', async () => {
  const ctx = setupTest();
  const first = buildMockV1AttemptRow().id;
  const second = buildMockV1AttemptRow().id;

  await ctx.worker.start(ctx.buildSpawnRequest(first, 'box'));

  const attempt = buildMockV1AttemptRow({
    id: first,
    atcSession: brandSchemas.atcSessionId.parse('s1-fake'),
  });

  await ctx.worker.stop(attempt);

  await ctx.worker.resumeKept(
    {
      atcSession: brandSchemas.atcSessionId.parse('s1-fake'),
      target: 'box',
      attempt: first,
      keptAt: ctx.clock.now(),
      caller: null,
    },
    { ...ctx.buildSpawnRequest(second, 'box'), prompt: 'Fix the two findings.' },
  );

  expect(ctx.atc.listMessages('s1-fake')).toStrictEqual(['Fix the two findings.']);
});

test('#resumeKept stops the woken session again when atc refuses the message', async () => {
  const ctx = setupTest();
  const first = buildMockV1AttemptRow().id;
  const second = buildMockV1AttemptRow().id;

  await ctx.worker.start(ctx.buildSpawnRequest(first, 'box'));

  const attempt = buildMockV1AttemptRow({
    id: first,
    atcSession: brandSchemas.atcSessionId.parse('s1-fake'),
  });

  await ctx.worker.stop(attempt);

  ctx.atc.failNext('atc_message_send', { kind: 'refusal', code: 'unsupported' });

  const outcome = await ctx.worker.resumeKept(
    {
      atcSession: brandSchemas.atcSessionId.parse('s1-fake'),
      target: 'box',
      attempt: first,
      keptAt: ctx.clock.now(),
      caller: null,
    },
    ctx.buildSpawnRequest(second, 'box'),
  );

  const reading = await ctx.worker.reconcile(attempt);

  expect([outcome.kind, reading.kind]).toStrictEqual(['refused', 'suspended']);
});

test('#resumeKept answers unknown when atc refuses the message and then the stop', async () => {
  const ctx = setupTest();
  const first = buildMockV1AttemptRow().id;
  const second = buildMockV1AttemptRow().id;

  await ctx.worker.start(ctx.buildSpawnRequest(first, 'box'));

  await ctx.worker.stop(
    buildMockV1AttemptRow({ id: first, atcSession: brandSchemas.atcSessionId.parse('s1-fake') }),
  );

  ctx.atc.failNext('atc_message_send', { kind: 'refusal', code: 'unsupported' });
  ctx.atc.failNext('atc_session_stop', { kind: 'refusal', code: 'host_leased' });

  const outcome = await ctx.worker.resumeKept(
    {
      atcSession: brandSchemas.atcSessionId.parse('s1-fake'),
      target: 'box',
      attempt: first,
      keptAt: ctx.clock.now(),
      caller: null,
    },
    ctx.buildSpawnRequest(second, 'box'),
  );

  expect(outcome).toStrictEqual({
    kind: 'unknown',
    reason: expect.stringContaining('host_leased'),
  });
});

test('#readTranscript reads every page of the transcript in order until a page with no rows', async () => {
  const ctx = setupTest();
  const attempt = buildMockV1AttemptRow({ atcSession: null });

  await ctx.worker.start(ctx.buildSpawnRequest(attempt.id, 'box'));

  const rows = Array.from({ length: 400 }, (_, index) => ({
    role: 'assistant' as const,
    text: `step ${index}`,
    tools: [],
    at: 1000 + index,
  }));

  ctx.atc.setTranscript('s1-fake', rows);

  const read = await ctx.worker.readTranscript(brandSchemas.atcSessionId.parse('s1-fake'));
  const received = await readTranscriptRows(read);

  const pages = ctx.atc.calls.filter((call) => call.tool === 'atc_transcript_read');

  expect({ received, isPaged: pages.length > 1 }).toStrictEqual({ received: rows, isPaged: true });
});

test('#readTranscript reads the first page at once, and each later page only as the rows are read', async () => {
  const ctx = setupTest();
  const attempt = buildMockV1AttemptRow({ atcSession: null });

  await ctx.worker.start(ctx.buildSpawnRequest(attempt.id, 'box'));

  const rows = Array.from({ length: 400 }, (_, index) => ({
    role: 'assistant' as const,
    text: `step ${index}`,
    tools: [],
    at: 1000 + index,
  }));

  ctx.atc.setTranscript('s1-fake', rows);

  await ctx.worker.readTranscript(brandSchemas.atcSessionId.parse('s1-fake'));

  const pages = ctx.atc.calls.filter((call) => call.tool === 'atc_transcript_read');

  expect(pages.length).toBe(1);
});

test('#readTranscript throws once atc answers a page whose cursor does not move on', async () => {
  const ctx = setupTest();
  const attempt = buildMockV1AttemptRow({ atcSession: null });

  await ctx.worker.start(ctx.buildSpawnRequest(attempt.id, 'box'));

  ctx.atc.answerAlways('atc_transcript_read', {
    rows: [{ role: 'user', text: 'Again.', tools: [], at: 1 }],
    cursor: 'c1',
    more: true,
  });

  const read = await ctx.worker.readTranscript(brandSchemas.atcSessionId.parse('s1-fake'));
  const [rows] = await Promise.allSettled([readTranscriptRows(read)]);

  const pages = ctx.atc.calls.filter((call) => call.tool === 'atc_transcript_read');

  expect([rows, pages.length]).toStrictEqual([
    { status: 'rejected', reason: expect.objectContaining({ code: 'malformed_answer' }) },
    2,
  ]);
});

test('#readTranscript answers unsupported for an agent whose transcript atc cannot read', async () => {
  const ctx = setupTest();
  const attempt = buildMockV1AttemptRow({ atcSession: null });

  await ctx.worker.start(ctx.buildSpawnRequest(attempt.id, 'box'));

  ctx.atc.failNext('atc_transcript_read', { kind: 'refusal', code: 'unsupported' });

  const read = await ctx.worker.readTranscript(brandSchemas.atcSessionId.parse('s1-fake'));

  expect(read).toStrictEqual({
    kind: 'unsupported',
    reason: expect.stringContaining('unsupported'),
  });
});

test('#readTranscript answers absent for a session atc does not list', async () => {
  const ctx = setupTest();

  const read = await ctx.worker.readTranscript(brandSchemas.atcSessionId.parse('s9-fake'));

  expect(read).toStrictEqual({ kind: 'absent' });
});

test('#readTranscript throws when atc no longer lists the session at a later page', async () => {
  const ctx = setupTest();
  const attempt = buildMockV1AttemptRow({ atcSession: null });

  await ctx.worker.start(ctx.buildSpawnRequest(attempt.id, 'box'));

  ctx.atc.setTranscript(
    's1-fake',
    Array.from({ length: 400 }, (_, index) => ({
      role: 'assistant' as const,
      text: `step ${index}`,
      tools: [],
      at: 1000 + index,
    })),
  );

  const read = await ctx.worker.readTranscript(brandSchemas.atcSessionId.parse('s1-fake'));

  ctx.atc.failNext('atc_transcript_read', { kind: 'refusal', code: 'no_such_session' });

  const [rows] = await Promise.allSettled([readTranscriptRows(read)]);

  expect(rows).toStrictEqual({
    status: 'rejected',
    reason: expect.objectContaining({ code: 'no_such_session' }),
  });
});

test('#readTranscript refuses a page that fails its schema, before boxxy reads a row', async () => {
  const ctx = setupTest();
  const attempt = buildMockV1AttemptRow({ atcSession: null });

  await ctx.worker.start(ctx.buildSpawnRequest(attempt.id, 'box'));

  ctx.atc.failNext('atc_transcript_read', {
    kind: 'malformed',
    result: {
      rows: [{ role: 'system', text: 'x', tools: [], at: null }],
      cursor: 'c',
      more: false,
    },
  });

  const read = ctx.worker.readTranscript(brandSchemas.atcSessionId.parse('s1-fake'));

  expect(read).rejects.toMatchObject({ code: 'malformed_answer' });
});

test('#readTranscript throws when atc does not answer', () => {
  const ctx = setupTest();

  ctx.atc.failNext('atc_transcript_read', { kind: 'no-answer' });

  const read = ctx.worker.readTranscript(brandSchemas.atcSessionId.parse('s1-fake'));

  expect(read).rejects.toThrow('atc gave no answer');
});

test('#readSessionRecord answers the record atc keeps for the session', async () => {
  const ctx = setupTest();
  const attempt = buildMockV1AttemptRow({ atcSession: null });

  await ctx.worker.start(ctx.buildSpawnRequest(attempt.id, 'box'));

  const record = {
    session: 's1-fake',
    target: 'box',
    revision: 1,
    updatedAt: '2026-11-01T09:00:00Z',
    scope: {
      workspace: { path: '/tmp/boxxy-test/repos/widget', branch: 'main', repoURL: null, sha: null },
      worktrees: [],
      branches: [{ name: 'feat/widget', repo: 'example/widget' }],
      pullRequests: [],
    },
  };

  ctx.atc.setSessionRecord('s1-fake', record);

  const read = await ctx.worker.readSessionRecord(brandSchemas.atcSessionId.parse('s1-fake'));

  expect(read).toStrictEqual({ kind: 'read', record });
});

test('#readSessionRecord answers absent for a session atc does not list', async () => {
  const ctx = setupTest();

  const read = await ctx.worker.readSessionRecord(brandSchemas.atcSessionId.parse('s9-fake'));

  expect(read).toStrictEqual({ kind: 'absent' });
});

test('#readSessionRecord refuses a record that fails its schema', async () => {
  const ctx = setupTest();
  const attempt = buildMockV1AttemptRow({ atcSession: null });

  await ctx.worker.start(ctx.buildSpawnRequest(attempt.id, 'box'));

  ctx.atc.setSessionRecord('s1-fake', { session: 's1-fake' });

  const read = ctx.worker.readSessionRecord(brandSchemas.atcSessionId.parse('s1-fake'));

  expect(read).rejects.toMatchObject({ code: 'malformed_answer' });
});
