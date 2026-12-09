import type { z } from 'zod';
import type { AnyStep, FunctionHandle } from '../types.ts';

export function defineFunction<S extends AnyStep, Settings extends z.ZodObject>(
  declaration: FunctionHandle<S, Settings>,
): FunctionHandle<S, Settings> {
  return declaration;
}
