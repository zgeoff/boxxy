import { expect, test } from 'bun:test';
import type { FlowFault, Result, Routed } from '@boxxy/engine';
import { createScriptedSender } from '../test-utils/create-scripted-sender.ts';
import { isRouteTimedOut } from '../utils/is-route-timed-out.ts';
import { makeTimeoutRetry } from './make-timeout-retry.ts';

function setupTest() {
  return { retry: makeTimeoutRetry() };
}

test('it sends a route that timed out again, and answers the first route that did not', async () => {
  const ctx = setupTest();

  const route = createScriptedSender<Result<Routed, FlowFault>>([
    { ok: false, failure: { kind: 'timed-out', limitMs: 100, request: 'route' } },
    { ok: false, failure: { kind: 'timed-out', limitMs: 100, request: 'route' } },
    { ok: true, value: { flow: 'write' } },
  ]);

  const routed = await ctx.retry(route.send, isRouteTimedOut);

  expect({ routed, sends: route.readSendCount() }).toStrictEqual({
    routed: { ok: true, value: { flow: 'write' } },
    sends: 3,
  });
});

test('it answers the third timeout without sending the route again', async () => {
  const ctx = setupTest();

  const route = createScriptedSender<Result<Routed, FlowFault>>([
    { ok: false, failure: { kind: 'timed-out', limitMs: 100, request: 'route' } },
    { ok: false, failure: { kind: 'timed-out', limitMs: 100, request: 'route' } },
    { ok: false, failure: { kind: 'timed-out', limitMs: 100, request: 'route' } },
    { ok: true, value: { flow: 'write' } },
  ]);

  const routed = await ctx.retry(route.send, isRouteTimedOut);

  expect({ routed, sends: route.readSendCount() }).toStrictEqual({
    routed: { ok: false, failure: { kind: 'timed-out', limitMs: 100, request: 'route' } },
    sends: 3,
  });
});

test('it counts the timeouts of every request it sends toward one limit', async () => {
  const ctx = setupTest();

  const first = createScriptedSender<Result<Routed, FlowFault>>([
    { ok: false, failure: { kind: 'timed-out', limitMs: 100, request: 'route' } },
    { ok: false, failure: { kind: 'timed-out', limitMs: 100, request: 'route' } },
    { ok: true, value: { flow: 'write' } },
  ]);

  const second = createScriptedSender<Result<Routed, FlowFault>>([
    { ok: false, failure: { kind: 'timed-out', limitMs: 100, request: 'route' } },
    { ok: true, value: { flow: 'write' } },
  ]);

  await ctx.retry(first.send, isRouteTimedOut);

  const routed = await ctx.retry(second.send, isRouteTimedOut);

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

    const route = createScriptedSender<Result<Routed, FlowFault>>([
      { ok: false, failure: row.fault },
      { ok: true, value: { flow: 'write' } },
    ]);

    const routed = await ctx.retry(route.send, isRouteTimedOut);

    expect({ routed, sends: route.readSendCount() }).toStrictEqual({
      routed: { ok: false, failure: row.fault },
      sends: 1,
    });
  },
);
