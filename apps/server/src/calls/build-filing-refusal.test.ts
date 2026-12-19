import { expect, test } from 'bun:test';
import type { FlowFault } from '@boxxy/engine';
import { ORPCError } from '@orpc/server';
import { buildFilingRefusal } from './build-filing-refusal.ts';

function setupTest() {
  return {
    buildRefusal: (fault: FlowFault) =>
      buildFilingRefusal(
        'memo',
        fault,
        (options) => new ORPCError('fields_refused', { message: options.message }),
      ),
  };
}

test('it refuses a route that timed out with BAD_REQUEST and a message that names the limit', () => {
  const ctx = setupTest();
  const refusal = ctx.buildRefusal({ kind: 'timed-out', limitMs: 100, request: 'route' });

  expect(refusal).toMatchObject({
    code: 'BAD_REQUEST',
    message: 'The item type memo files no item: the route passed the 100 ms limit',
  });
});

test('it refuses a copy replay that timed out with BAD_REQUEST and a message that names the replay', () => {
  const ctx = setupTest();
  const refusal = ctx.buildRefusal({ kind: 'timed-out', limitMs: 100, request: 'evaluate' });

  expect(refusal).toMatchObject({
    code: 'BAD_REQUEST',
    message: 'The item type memo files no item: the flow replay passed the 100 ms limit',
  });
});

test.each([
  { breaks: 'a line feed', message: 'Invalid configuration\n  Provide a default' },
  { breaks: 'a carriage return', message: 'Invalid configuration\rProvide a default' },
  { breaks: 'a CRLF', message: 'Invalid configuration\r\nProvide a default' },
  { breaks: 'a line separator', message: 'Invalid configuration\u2028Provide a default' },
  { breaks: 'a vertical tab', message: 'Invalid configuration\vProvide a default' },
  { breaks: 'a form feed', message: 'Invalid configuration\fProvide a default' },
  { breaks: 'a next-line character', message: 'Invalid configuration\u0085Provide a default' },
])(
  'it refuses a route that threw a message broken by $breaks with a message on one line',
  (row) => {
    const ctx = setupTest();
    const refusal = ctx.buildRefusal({ kind: 'threw', message: row.message });

    expect(refusal).toMatchObject({
      code: 'BAD_REQUEST',
      message: 'The item type memo files no item: Invalid configuration Provide a default',
    });
  },
);

test('it refuses a route that threw with BAD_REQUEST and the message it threw', () => {
  const ctx = setupTest();
  const refusal = ctx.buildRefusal({ kind: 'threw', message: 'route is not a function' });

  expect(refusal).toMatchObject({
    code: 'BAD_REQUEST',
    message: 'The item type memo files no item: route is not a function',
  });
});

test('it refuses an item type whose name holds a line break with a message on one line', () => {
  const refusal = buildFilingRefusal(
    'memo\nextra',
    { kind: 'unknown-item-type', key: 'memo/1', filedType: 'memo\nextra' },
    (options) => new ORPCError('fields_refused', { message: options.message }),
  );

  expect(refusal).toMatchObject({
    code: 'BAD_REQUEST',
    message:
      'The item type memo extra files no item: the filing memo/1 names the item type memo extra, which the version lacks',
  });
});

test('it refuses a route that threw with no message with a message that says it threw', () => {
  const ctx = setupTest();
  const refusal = ctx.buildRefusal({ kind: 'threw', message: '' });

  expect(refusal).toMatchObject({
    code: 'BAD_REQUEST',
    message: 'The item type memo files no item: the code threw with no message',
  });
});
