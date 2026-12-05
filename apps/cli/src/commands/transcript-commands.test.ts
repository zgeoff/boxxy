import { expect, test } from 'bun:test';
import { settleAttempt } from '@boxxy/dispatch';
import type { AttemptRow, ItemId, TranscriptRow } from '@boxxy/model';
import { brandSchemas } from '@boxxy/model';
import invariant from 'tiny-invariant';
import { createTestCLI } from '../test-utils/create-test-cli.ts';

async function setupTest() {
  const cli = await createTestCLI();

  const server = cli.server;

  return {
    ...cli,

    // A build that ran 10 seconds and stalled, its session holding one row a millisecond from its
    // start, `count` rows in all; the next tick saves and forgets the session.
    stallBuild: async (count: number): Promise<StalledBuild> => {
      const attempt = await server.seedStartedAttempt(brandSchemas.phaseName.parse('build'));

      invariant(attempt.atcSession !== null && attempt.startedAt !== null, 'the build started');

      const startedAt = attempt.startedAt;

      const rows = Array.from({ length: count }, (_, index) => ({
        role: 'assistant' as const,
        text: `Step ${index}.`,
        tools: [],
        at: startedAt + index,
      }));

      server.dispatch.worker.setTranscript(attempt.atcSession, rows);
      server.dispatch.clock.advance(10_000);

      await settleAttempt({
        spawn: server.dispatch.spawn,
        store: server.dispatch.store,
        attempt: attempt.id,
        forced: 'stalled',
        sessionStopped: true,
        rules: server.dispatch.rules(),
        actor: `boxxy:runner:${server.dispatch.runner}`,
        now: server.dispatch.clock.now(),
        newId: server.dispatch.newId,
      });

      return { stalled: await server.dispatch.readAttempt(attempt.id), rows };
    },

    // the latest attempt of the item, such as the retry that a tick claims after a stall
    readLatestAttempt: async (item: ItemId): Promise<AttemptRow> => {
      const attempts = await server.deps.store.read((tx) => tx.listItemAttempts(item));

      const latest = attempts.at(-1);

      invariant(latest !== undefined, 'the item has an attempt');

      return latest;
    },
  };
}

interface StalledBuild {
  readonly stalled: AttemptRow;
  readonly rows: readonly TranscriptRow[];
}

test('#attempt transcript prints the header and every row as JSON lines, across pages', async () => {
  const ctx = await setupTest();
  const build = await ctx.stallBuild(600);

  await ctx.server.tick();

  const result = await ctx.run(['attempt', 'transcript', build.stalled.id]);

  const expected = [
    { atcSession: build.stalled.atcSession, record: null, exitDetail: null },
    ...build.rows,
  ].map((line) => `${JSON.stringify(line)}\n`);

  expect(result).toStrictEqual({ exitCode: 0, stdout: expected.join(''), stderr: '' });
});

test('#attempt transcript prints each page as it arrives', async () => {
  const ctx = await setupTest();
  const build = await ctx.stallBuild(600);

  await ctx.server.tick();
  await ctx.run(['attempt', 'transcript', build.stalled.id]);

  const lines = ctx.printed.map((chunk) => chunk.split('\n').length - 1);

  expect(lines).toStrictEqual([501, 100]);
});

test('#attempt transcript exits 1 and gives the error when the transcript is missing', async () => {
  const ctx = await setupTest();

  ctx.server.dispatch.worker.failNext('readTranscript', {
    kind: 'unknown',
    reason: 'atc gave no answer',
  });

  const build = await ctx.stallBuild(0);

  const stalled = build.stalled;

  await ctx.server.tick();

  const result = await ctx.run(['attempt', 'transcript', stalled.id]);

  expect(result).toStrictEqual({
    exitCode: 1,
    stdout: '',
    stderr: `the transcript of attempt ${stalled.id} is missing: atc gave no answer\n`,
  });
});

test('#attempt transcript exits 2 and says to try later before cleanup saves the transcript', async () => {
  const ctx = await setupTest();
  const attempt = await ctx.server.seedStartedAttempt(brandSchemas.phaseName.parse('build'));
  const result = await ctx.run(['attempt', 'transcript', attempt.id]);

  expect(result).toStrictEqual({
    exitCode: 2,
    stdout: '',
    stderr: `the transcript of attempt ${attempt.id} is saved once boxxy forgets its session; try again later\n`,
  });
});

test('#attempt transcript exits 1 and names the attempt that does not exist', async () => {
  const ctx = await setupTest();
  const result = await ctx.run(['attempt', 'transcript', 'no-such-attempt']);

  expect({ exitCode: result.exitCode, stderr: result.stderr }).toStrictEqual({
    exitCode: 1,
    stderr: 'error: NOT_FOUND: no such attempt {"attempt":"no-such-attempt"}\n',
  });
});

test('#attempt transcript prints, for a session, the transcript of an earlier attempt of its item', async () => {
  const ctx = await setupTest();
  const build = await ctx.stallBuild(2);

  await ctx.server.tick();

  const retry = await ctx.readLatestAttempt(build.stalled.item);

  ctx.server.callerProof.setCaller(retry.caller);

  const result = await ctx.run(['attempt', 'transcript', build.stalled.id], { from: 'session' });

  const expected = [
    { atcSession: build.stalled.atcSession, record: null, exitDetail: null },
    ...build.rows,
  ].map((line) => `${JSON.stringify(line)}\n`);

  expect(result).toStrictEqual({ exitCode: 0, stdout: expected.join(''), stderr: '' });
});

test('#attempt transcript exits 1 for a session and names as missing an attempt of another item', async () => {
  const ctx = await setupTest();
  const build = await ctx.stallBuild(2);

  await ctx.server.tick();

  const other = await ctx.server.seedStartedAttempt(brandSchemas.phaseName.parse('build'));

  ctx.server.callerProof.setCaller(other.caller);

  const result = await ctx.run(['attempt', 'transcript', build.stalled.id], { from: 'session' });

  expect(result).toStrictEqual({
    exitCode: 1,
    stdout: '',
    stderr: `error: NOT_FOUND: no such attempt {"attempt":"${build.stalled.id}"}\n`,
  });
});
