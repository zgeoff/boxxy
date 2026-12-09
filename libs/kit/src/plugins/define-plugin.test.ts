import { expect, test } from 'bun:test';
import { z } from 'zod';
import { defineFunction } from '../functions/define-function.ts';
import { defineStep } from '../steps/define-step.ts';
import { definePlugin } from './define-plugin.ts';

test('it returns the plug-in it is given', () => {
  const check = defineStep({
    name: 'check',
    input: z.object({ text: z.string() }),
    outcomes: { passed: z.object({}) },
  });

  const lengthCheck = defineFunction({ name: 'length-check', step: check, settings: z.object({}) });

  const plugin = {
    name: 'writing',
    steps: [check],
    functions: [lengthCheck],
    settings: z.object({ team: z.string() }),
  };

  expect(definePlugin(plugin)).toBe(plugin);
});
