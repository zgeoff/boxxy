import { expect, test } from 'bun:test';
import type { AttemptRow } from '@boxxy/model';
import { brandSchemas } from '@boxxy/model';
import invariant from 'tiny-invariant';
import { createTestDispatch } from '../test-utils/create-test-dispatch.ts';
import { writeAttemptNote } from './write-attempt-note.ts';

async function setupTest() {
  const dispatch = await createTestDispatch();

  return {
    ...dispatch,
    startBuild: async (): Promise<AttemptRow> => {
      await dispatch.seedItem({ phase: brandSchemas.phaseName.parse('build') });

      const claim = await dispatch.claim();

      invariant(claim?.attempt.phase === 'build', 'the claim picks the build');

      return dispatch.readAttempt(claim.attempt.id);
    },
    note: (attempt: AttemptRow, text: string) =>
      writeAttemptNote({
        store: dispatch.store,
        call: dispatch.buildCallRef(attempt),
        text,
        now: dispatch.clock.now(),
      }),
    readNotes: (attempt: AttemptRow) =>
      dispatch.store.read((tx) => tx.listAttemptNotes(attempt.id)),
  };
}

test('it stores the note with the next number and the time', async () => {
  const ctx = await setupTest();
  const attempt = await ctx.startBuild();

  await ctx.note(attempt, 'Wrote the parser.');

  const answer = await ctx.note(attempt, 'Next, the tests.');
  const notes = await ctx.readNotes(attempt);

  expect(answer).toStrictEqual({ kind: 'noted', seq: 2 });

  expect(notes).toStrictEqual([
    { attempt: attempt.id, seq: 1, at: ctx.clock.now(), text: 'Wrote the parser.' },
    { attempt: attempt.id, seq: 2, at: ctx.clock.now(), text: 'Next, the tests.' },
  ]);
});

test('it refuses a note over 2,000 characters and stores nothing', async () => {
  const ctx = await setupTest();
  const attempt = await ctx.startBuild();
  const answer = await ctx.note(attempt, 'x'.repeat(2001));

  expect([answer, await ctx.readNotes(attempt)]).toStrictEqual([
    { kind: 'refused', reason: 'too-long' },
    [],
  ]);
});

test('it refuses the 51st note of one attempt', async () => {
  const ctx = await setupTest();
  const attempt = await ctx.startBuild();

  for (let index = 1; index <= 50; index += 1) {
    await ctx.note(attempt, `Step ${index} done.`);
  }

  const answer = await ctx.note(attempt, 'One more step.');
  const notes = await ctx.readNotes(attempt);

  expect([answer, notes.length]).toStrictEqual([{ kind: 'refused', reason: 'too-many' }, 50]);
});

test('it refuses a call that names an attempt the session no longer carries', async () => {
  const ctx = await setupTest();
  const attempt = await ctx.startBuild();

  const answer = await writeAttemptNote({
    store: ctx.store,
    call: { ...ctx.buildCallRef(attempt), attempt: brandSchemas.attemptId.parse(ctx.newId()) },
    text: 'Wrote the parser.',
    now: ctx.clock.now(),
  });

  expect([answer, await ctx.readNotes(attempt)]).toStrictEqual([
    { kind: 'refused', reason: 'not-current' },
    [],
  ]);
});

test('it refuses a call from a caller that the attempt does not hold', async () => {
  const ctx = await setupTest();
  const attempt = await ctx.startBuild();

  const answer = await writeAttemptNote({
    store: ctx.store,
    call: {
      ...ctx.buildCallRef(attempt),
      caller: { issuer: 'fake-worker', subject: 'another-machine' },
    },
    text: 'Wrote the parser.',
    now: ctx.clock.now(),
  });

  expect(answer).toStrictEqual({ kind: 'refused', reason: 'no-attempt' });
});
