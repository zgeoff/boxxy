import { expect, test } from 'bun:test';
import { z } from 'zod';
import { defineStep } from '../steps/define-step.ts';
import { defineProcess } from './define-process.ts';

test('it returns the process declaration it is given', () => {
  const check = defineStep({
    name: 'check',
    input: z.object({ text: z.string() }),
    outcomes: { passed: z.object({}) },
  });

  const declaration = {
    name: 'lint',
    step: check,
    settings: z.object({}),
    effects: 'read' as const,
  };

  expect(defineProcess(declaration)).toBe(declaration);
});
