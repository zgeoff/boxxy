import { expect, onTestFinished, test } from 'bun:test';
import { appendFile } from 'node:fs/promises';
import path from 'node:path';
import type { Delivered } from '@boxxy/kit/server';
import { waitFor } from '@zgeoff/testing';
import { createTempDir } from '@zgeoff/testing/fs';
import { createPitchFeed } from './create-pitch-feed.ts';

function setupTest() {
  const folder = createTempDir('boxxy-pitch-feed').path;
  const file = path.join(folder, 'pitches.jsonl');
  const delivered: unknown[] = [];
  const logs: string[] = [];

  // the answer to each delivery, in turn; `filed` once the list runs out
  const answers: Delivered[] = [];

  // a delivery waits on the first gate in this list, if there is one, before it answers
  const gates: PromiseWithResolvers<void>[] = [];

  const feed = createPitchFeed({
    path: file,
    pollMs: 10,
    log: (line) => {
      logs.push(line);
    },
  });

  const running = feed.start(async (payload) => {
    delivered.push(payload);

    await gates.shift()?.promise;

    return answers.shift() ?? { kind: 'filed', items: [] };
  });

  onTestFinished(() => running.stop());

  return {
    delivered,
    logs,
    answers,
    gates,
    running,
    append: (text: string) => appendFile(file, text),
  };
}

test('it delivers each complete line of the file in order', async () => {
  const ctx = setupTest();

  await ctx.append('{"pitchID":"p1","topic":"Tides"}\n{"pitchID":"p2","topic":"Moons"}\n');

  await waitFor(() => {
    expect(ctx.delivered).toHaveLength(2);
  });

  expect(ctx.delivered).toStrictEqual([
    { pitchID: 'p1', topic: 'Tides' },
    { pitchID: 'p2', topic: 'Moons' },
  ]);
});

test('it waits for a line to end before it delivers it', async () => {
  const ctx = setupTest();

  await ctx.append('{"pitchID":"p1","topic":"Tides"}\n{"pitchID":"p2",');

  await waitFor(() => {
    expect(ctx.delivered).toHaveLength(1);
  });

  await ctx.append('"topic":"Moons"}\n');

  await waitFor(() => {
    expect(ctx.delivered).toHaveLength(2);
  });

  expect(ctx.delivered).toStrictEqual([
    { pitchID: 'p1', topic: 'Tides' },
    { pitchID: 'p2', topic: 'Moons' },
  ]);
});

test('it sends a pitch again when the server answers retry, and logs why', async () => {
  const ctx = setupTest();

  ctx.answers.push({ kind: 'retry', reason: 'the server has no live version yet' });

  await ctx.append('{"pitchID":"p1","topic":"Tides"}\n');

  await waitFor(() => {
    expect(ctx.delivered).toHaveLength(2);
  });

  expect({ delivered: ctx.delivered, logs: ctx.logs }).toStrictEqual({
    delivered: [
      { pitchID: 'p1', topic: 'Tides' },
      { pitchID: 'p1', topic: 'Tides' },
    ],
    logs: ['pitch feed: a pitch will be sent again: the server has no live version yet'],
  });
});

test('it goes on after a refused pitch, and logs it once', async () => {
  const ctx = setupTest();

  ctx.answers.push({ kind: 'refused', reason: 'the source pitch-to-essay refuses the payload' });

  await ctx.append('not json\n{"pitchID":"p2","topic":"Moons"}\n');

  await waitFor(() => {
    expect(ctx.delivered).toHaveLength(2);
  });

  expect({ delivered: ctx.delivered, logs: ctx.logs }).toStrictEqual({
    delivered: ['not json', { pitchID: 'p2', topic: 'Moons' }],
    logs: ['pitch feed: a pitch was refused: the source pitch-to-essay refuses the payload'],
  });
});

test('it finishes the delivery in hand when it stops, and delivers no line after it', async () => {
  const ctx = setupTest();
  const gate = Promise.withResolvers<void>();

  ctx.gates.push(gate);

  await ctx.append('{"pitchID":"p1","topic":"Tides"}\n{"pitchID":"p2","topic":"Moons"}\n');

  await waitFor(() => {
    expect(ctx.delivered).toHaveLength(1);
  });

  const stopping = ctx.running.stop();

  gate.resolve();

  await stopping;

  expect(ctx.delivered).toStrictEqual([{ pitchID: 'p1', topic: 'Tides' }]);
});
