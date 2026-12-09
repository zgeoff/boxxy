import type { z } from 'zod';
import type { AnyStep, ProcessHandle } from '../types.ts';

export function defineProcess<S extends AnyStep, Settings extends z.ZodObject>(
  declaration: ProcessHandle<S, Settings>,
): ProcessHandle<S, Settings> {
  return declaration;
}
