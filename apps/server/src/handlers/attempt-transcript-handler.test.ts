import { expect, test } from 'bun:test';
import { settleAttempt } from '@boxxy/dispatch';
import type { AttemptRow, TranscriptRow } from '@boxxy/model';
import { brandSchemas } from '@boxxy/model';
import { buildMockAttemptTranscriptRow } from '@boxxy/model/test-utils/build-mock-attempt-transcript-row';
import invariant from 'tiny-invariant';
import { buildRPCRequest } from '../test-utils/build-rpc-request.ts';
import { createTestServer } from '../test-utils/create-test-server.ts';

async function setupTest() {
  const server = await createTestServer();

  return {
    ...server,
    callOwner: async (procedure: string, input: unknown) => {
      const response = await server.owner(buildRPCRequest({ procedure, input }));
      const body: unknown = await response.json();

      return { status: response.status, body };
    },

    // A build that ran 10 seconds and stalled. Its session holds the rows that `buildRows` makes
    // from the build's start, and the tick saves and forgets the session.
    endBuild: async (
      buildRows: (startedAt: number) => readonly TranscriptRow[],
    ): Promise<AttemptRow> => {
      const attempt = await server.seedStartedAttempt(brandSchemas.phaseName.parse('build'));

      invariant(attempt.atcSession !== null && attempt.startedAt !== null, 'the build started');

      server.dispatch.worker.setTranscript(attempt.atcSession, buildRows(attempt.startedAt));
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

      await server.tick();

      return server.dispatch.readAttempt(attempt.id);
    },
  };
}

test('#transcript answers a page of the saved rows with the header and the cursor of the next page', async () => {
  const ctx = await setupTest();

  const ended = await ctx.endBuild((startedAt) =>
    [1, 2, 3].map((index) => ({
      role: 'assistant' as const,
      text: `Step ${index}.`,
      tools: [],
      at: startedAt + index,
    })),
  );

  const answer = await ctx.callOwner('attempt.transcript', {
    attempt: ended.id,
    cursor: '1',
    limit: 1,
  });

  expect(answer).toStrictEqual({
    status: 200,
    body: {
      json: {
        state: 'saved',
        header: { atcSession: ended.atcSession, record: null, exitDetail: null },
        rows: [{ role: 'assistant', text: 'Step 2.', tools: [], at: expect.any(Number) }],
        next: '2',
      },
    },
  });
});

test('#transcript answers only the rows from the start of the attempt up to its end', async () => {
  const ctx = await setupTest();

  const ended = await ctx.endBuild((startedAt) => [
    { role: 'user', text: 'An earlier attempt.', tools: [], at: startedAt - 1 },
    { role: 'user', text: 'Build it.', tools: [], at: startedAt },
    { role: 'assistant', text: 'Built.', tools: [], at: startedAt + 9999 },
    { role: 'user', text: 'A later attempt.', tools: [], at: startedAt + 10_000 },
  ]);

  const answer = await ctx.callOwner('attempt.transcript', { attempt: ended.id });

  expect(answer.body).toMatchObject({
    json: {
      rows: [
        expect.objectContaining({ text: 'Build it.' }),
        expect.objectContaining({ text: 'Built.' }),
      ],
      next: null,
    },
  });
});

test('#transcript answers the missing state with its error when cleanup could not save it', async () => {
  const ctx = await setupTest();

  ctx.dispatch.worker.failNext('readTranscript', {
    kind: 'unknown',
    reason: 'atc gave no answer',
  });

  const ended = await ctx.endBuild(() => []);
  const answer = await ctx.callOwner('attempt.transcript', { attempt: ended.id });

  expect(answer).toStrictEqual({
    status: 200,
    body: { json: { state: 'missing', error: 'atc gave no answer' } },
  });
});

test('#transcript answers the missing state for a saved row whose file the archive lacks', async () => {
  const ctx = await setupTest();
  const attempt = await ctx.seedStartedAttempt(brandSchemas.phaseName.parse('build'));

  const row = buildMockAttemptTranscriptRow({ attempt: attempt.id, path: 'gone.jsonl.gz' });

  await ctx.dispatch.store.exclusive((tx) =>
    tx.applyChange({
      at: ctx.dispatch.clock.now(),
      writes: [{ op: 'insert', table: 'attempt_transcripts', row }],
      facts: [],
    }),
  );

  const answer = await ctx.callOwner('attempt.transcript', { attempt: attempt.id });

  expect(answer).toStrictEqual({
    status: 200,
    body: { json: { state: 'missing', error: 'the archive holds no file gone.jsonl.gz' } },
  });
});

test('#transcript answers the not-saved state before cleanup reaches the attempt', async () => {
  const ctx = await setupTest();
  const attempt = await ctx.seedStartedAttempt(brandSchemas.phaseName.parse('build'));
  const answer = await ctx.callOwner('attempt.transcript', { attempt: attempt.id });

  expect(answer).toStrictEqual({ status: 200, body: { json: { state: 'not-saved' } } });
});

test('#transcript answers NOT_FOUND for an attempt that does not exist', async () => {
  const ctx = await setupTest();
  const answer = await ctx.callOwner('attempt.transcript', { attempt: 'no-such-attempt' });

  expect(answer).toMatchObject({
    status: 404,
    body: { json: { code: 'NOT_FOUND', data: { attempt: 'no-such-attempt' } } },
  });
});

test('#transcript refuses a limit over 500', async () => {
  const ctx = await setupTest();
  const attempt = await ctx.seedStartedAttempt(brandSchemas.phaseName.parse('build'));
  const answer = await ctx.callOwner('attempt.transcript', { attempt: attempt.id, limit: 501 });

  expect(answer.status).toBe(400);
});

test('#get answers the transcript of the attempt beside its row', async () => {
  const ctx = await setupTest();

  const ended = await ctx.endBuild((startedAt) => [
    { role: 'user', text: 'Build it.', tools: [], at: startedAt },
  ]);

  const answer = await ctx.callOwner('attempt.get', { attempt: ended.id });

  expect(answer.body).toMatchObject({
    json: {
      id: ended.id,
      transcript: {
        state: 'saved',
        bytes: expect.any(Number),
        rows: 1,
        savedAt: expect.any(Number),
      },
    },
  });
});

test('#get answers a null transcript before cleanup reaches the attempt', async () => {
  const ctx = await setupTest();
  const attempt = await ctx.seedStartedAttempt(brandSchemas.phaseName.parse('build'));
  const answer = await ctx.callOwner('attempt.get', { attempt: attempt.id });

  expect(answer.body).toMatchObject({ json: { id: attempt.id, transcript: null } });
});
