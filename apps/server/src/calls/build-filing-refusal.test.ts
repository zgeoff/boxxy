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

test('it refuses fields the item type refuses with the declared fields_refused', () => {
  const ctx = setupTest();
  const refusal = ctx.buildRefusal({ kind: 'fields-refused', issues: ['fields.text: Required'] });

  expect(refusal).toMatchObject({
    code: 'fields_refused',
    message: 'The item type memo refuses the fields: fields.text: Required',
  });
});
