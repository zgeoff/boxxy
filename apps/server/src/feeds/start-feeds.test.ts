import { expect, test } from 'bun:test';
import { definePlugin } from '@boxxy/kit';
import type { Feed } from '@boxxy/kit/server';
import { ignoreRejection } from '@zgeoff/std';
import { z } from 'zod';
import type { ServerPlugin } from '../types.ts';
import type { Deliverer } from './create-deliverer.ts';
import { startFeeds } from './start-feeds.ts';

function setupTest() {
  // what happened, in order
  const steps: string[] = [];
  const logs: string[] = [];

  const deliverer: Deliverer = {
    deliver: (event, payload) => {
      steps.push(`deliver ${event} ${JSON.stringify(payload)}`);

      return Promise.resolve({ kind: 'filed', items: [] });
    },
    close: () => {
      steps.push('close deliverer');

      return Promise.resolve();
    },
  };

  const buildFeed = (event: string, stopError: Error | undefined): Feed => ({
    start: (deliver) => {
      steps.push(`start ${event}`);

      ignoreRejection(deliver({ from: event }), 'the deliverer above always answers');

      return {
        stop: () => {
          steps.push(`stop ${event}`);

          return stopError === undefined ? Promise.resolve() : Promise.reject(stopError);
        },
      };
    },
  });

  // a plug-in whose feeds are the named events; a feed named in `stopErrors` rejects its stop
  const buildPlugin = (
    events: readonly string[],
    stopErrors: ReadonlyMap<string, Error> = new Map(),
  ): ServerPlugin => ({
    plugin: definePlugin({
      name: 'noting',
      events: events.map((name) => ({ kind: 'event' as const, name, payload: z.object({}) })),
    }),
    hosts: {},
    functions: {},
    feeds: Object.fromEntries(events.map((name) => [name, buildFeed(name, stopErrors.get(name))])),
  });

  return { steps, logs, deliverer, buildPlugin };
}

test('it starts each feed with a deliver that names its own event', async () => {
  const ctx = setupTest();

  await startFeeds([ctx.buildPlugin(['note-reported'])], ctx.deliverer, () => {});

  expect(ctx.steps).toStrictEqual([
    'start note-reported',
    'deliver note-reported {"from":"note-reported"}',
  ]);
});

test('it closes the deliverer, then stops every feed', async () => {
  const ctx = setupTest();

  const running = await startFeeds([ctx.buildPlugin(['one', 'two'])], ctx.deliverer, () => {});

  ctx.steps.length = 0;

  await running.stop();

  expect(ctx.steps).toStrictEqual(['close deliverer', 'stop one', 'stop two']);
});

test('it logs a feed that fails to stop, and still stops the others', async () => {
  const ctx = setupTest();

  const stuck = new Map([['one', new Error('the socket stuck')]]);

  const running = await startFeeds(
    [ctx.buildPlugin(['one', 'two'], stuck)],
    ctx.deliverer,
    (line) => {
      ctx.logs.push(line);
    },
  );

  await running.stop();

  const stopped = ctx.steps.filter((step) => step.startsWith('stop'));

  expect({ logs: ctx.logs, stopped }).toStrictEqual({
    logs: ['the feed of one failed to stop: the socket stuck'],
    stopped: ['stop one', 'stop two'],
  });
});
