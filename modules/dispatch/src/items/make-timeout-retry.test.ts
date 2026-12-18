import { expect, test } from 'bun:test';
import type { FlowFault, Result, Routed } from '@boxxy/engine';
import { isRouteTimedOut } from '../utils/is-route-timed-out.ts';
import { makeTimeoutRetry } from './make-timeout-retry.ts';

function setupTest() {
  return {
    scriptRoutes: (answers: readonly Result<Routed, FlowFault>[]) => {
      const pending = [...answers];
      let sends = 0;

      return {
        send: () => {
          sends += 1;

          const answer = pending.shift();

          return answer === undefined
            ? Promise.reject(new Error('the route was sent more times than the test answers'))
            : Promise.resolve(answer);
        },
        readSendCount: () => sends,
      };
    },
  };
}

test('it sends a route that timed out again, and answers the first route that did not', async () => {
  const ctx = setupTest();

  const route = ctx.scriptRoutes([
    { ok: false, failure: { kind: 'timed-out', limitMs: 100, request: 'route' } },
    { ok: false, failure: { kind: 'timed-out', limitMs: 100, request: 'route' } },
    { ok: true, value: { flow: 'write' } },
  ]);

  const routed = await makeTimeoutRetry()(route.send, isRouteTimedOut);

  expect({ routed, sends: route.readSendCount() }).toStrictEqual({
    routed: { ok: true, value: { flow: 'write' } },
    sends: 3,
  });
});

test('it answers the third timeout without sending the route again', async () => {
  const ctx = setupTest();

  const route = ctx.scriptRoutes([
    { ok: false, failure: { kind: 'timed-out', limitMs: 100, request: 'route' } },
    { ok: false, failure: { kind: 'timed-out', limitMs: 100, request: 'route' } },
    { ok: false, failure: { kind: 'timed-out', limitMs: 100, request: 'route' } },
    { ok: true, value: { flow: 'write' } },
  ]);

  const routed = await makeTimeoutRetry()(route.send, isRouteTimedOut);

  expect({ routed, sends: route.readSendCount() }).toStrictEqual({
    routed: { ok: false, failure: { kind: 'timed-out', limitMs: 100, request: 'route' } },
    sends: 3,
  });
});

test('it counts the timeouts of every request it sends toward one limit', async () => {
  const ctx = setupTest();

  const first = ctx.scriptRoutes([
    { ok: false, failure: { kind: 'timed-out', limitMs: 100, request: 'route' } },
    { ok: false, failure: { kind: 'timed-out', limitMs: 100, request: 'route' } },
    { ok: true, value: { flow: 'write' } },
  ]);

  const second = ctx.scriptRoutes([
    { ok: false, failure: { kind: 'timed-out', limitMs: 100, request: 'route' } },
    { ok: true, value: { flow: 'write' } },
  ]);

  const retry = makeTimeoutRetry();

  await retry(first.send, isRouteTimedOut);

  const routed = await retry(second.send, isRouteTimedOut);

  expect({ routed, sends: second.readSendCount() }).toStrictEqual({
    routed: { ok: false, failure: { kind: 'timed-out', limitMs: 100, request: 'route' } },
    sends: 1,
  });
});

test.each([
  { kind: 'threw', fault: { kind: 'threw', message: 'route is not a function' } },
  { kind: 'fields-refused', fault: { kind: 'fields-refused', issues: ['fields.brief: Required'] } },
  {
    kind: 'unknown-item-type',
    fault: { kind: 'unknown-item-type', key: 'memo/1', filedType: 'memo' },
  },
] satisfies readonly { kind: string; fault: FlowFault }[])(
  'it answers a route that failed with $kind after one send',
  async (row) => {
    const ctx = setupTest();

    const route = ctx.scriptRoutes([
      { ok: false, failure: row.fault },
      { ok: true, value: { flow: 'write' } },
    ]);

    const routed = await makeTimeoutRetry()(route.send, isRouteTimedOut);

    expect({ routed, sends: route.readSendCount() }).toStrictEqual({
      routed: { ok: false, failure: row.fault },
      sends: 1,
    });
  },
);
