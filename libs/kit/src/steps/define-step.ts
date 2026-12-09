import type { z } from 'zod';
import type { OutcomeSchemas, Step } from '../types.ts';

export function defineStep<
  const Name extends string,
  Input extends z.ZodObject,
  Outcomes extends OutcomeSchemas,
>(step: Step<Name, Input, Outcomes>): Step<Name, Input, Outcomes> {
  return step;
}
