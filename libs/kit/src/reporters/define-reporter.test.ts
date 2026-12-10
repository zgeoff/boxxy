import { expect, expectTypeOf, test } from 'bun:test';
import { z } from 'zod';
import { defineReporter } from './define-reporter.ts';

test('it returns the reporter it is given', () => {
  const reporter = { name: 'chat-message', settings: z.object({ channel: z.string() }) };

  expect(defineReporter(reporter)).toBe(reporter);
});

test("it types a reporter's name as written", () => {
  const reporter = defineReporter({
    name: 'chat-message',
    settings: z.object({ channel: z.string() }),
  });

  expectTypeOf(reporter.name).toEqualTypeOf<'chat-message'>();
});
