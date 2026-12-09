import type { z } from 'zod';
import type { AnyStep, ProcessHandle, ProcessWorker } from '../types.ts';

export function proc<S extends AnyStep, Settings extends z.ZodObject>(
  handle: ProcessHandle<S, Settings>,
): ProcessWorker<S, Settings> {
  return {
    name: 'proc',
    settings: handle.settings,
    can: { continue: false },
    effects: handle.effects ?? 'write',
    process: handle.name,
    step: handle.step,
  };
}
