import type { z } from 'zod';
import type { Reporter } from '../types.ts';

export function defineReporter<const Name extends string, Settings extends z.ZodObject>(
  reporter: Reporter<Name, Settings>,
): Reporter<Name, Settings> {
  return reporter;
}
