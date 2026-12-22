import { expect, test } from 'bun:test';
import { z } from 'zod';
import { defineStep } from '../steps/define-step.ts';
import type { Outcome } from '../types.ts';
import { defineFunction } from './define-function.ts';
import { hostFunction } from './host-function.ts';

test("it runs the function's body with the input and the attempt's context", async () => {
  const check = defineStep({
    name: 'check',
    input: z.object({ text: z.string() }),
    outcomes: {
      passed: z.object({}),
      'changes-requested': z.object({ findings: z.string().array() }),
    },
  });

  const lengthCheck = defineFunction({
    name: 'length-check',
    step: check,
    settings: z.object({ maxWords: z.number() }),
  });

  const body = hostFunction(lengthCheck, (input, context) => {
    const words = input.text.split(' ').length;

    const result: Outcome<typeof check> =
      words <= context.settings.maxWords
        ? { outcome: 'passed', value: {} }
        : { outcome: 'changes-requested', value: { findings: [`${words} words`] } };

    return Promise.resolve(result);
  });

  const result = body.run(
    { text: 'one two three' },
    {
      settings: { maxWords: 2 },
      signal: new AbortController().signal,
      attemptId: 'attempt-1',
      timeoutMinutes: null,
      try: null,
    },
  );

  await expect(result).resolves.toStrictEqual({
    outcome: 'changes-requested',
    value: { findings: ['3 words'] },
  });
});

test('it keeps the handle of the function it hosts', () => {
  const check = defineStep({
    name: 'check',
    input: z.object({ text: z.string() }),
    outcomes: { passed: z.object({}) },
  });

  const lengthCheck = defineFunction({ name: 'length-check', step: check, settings: z.object({}) });
  const body = hostFunction(lengthCheck, () => Promise.resolve({ outcome: 'passed', value: {} }));

  expect(body.function).toBe(lengthCheck);
});
