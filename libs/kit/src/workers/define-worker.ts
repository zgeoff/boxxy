import type { z } from 'zod';
import type { Worker } from '../types.ts';

export function defineWorker<const Name extends string, Settings extends z.ZodObject>(
  worker: Worker<Name, Settings>,
): Worker<Name, Settings> {
  return worker;
}
