import type { z } from 'zod';
import type { AnyStep, FunctionHandle, FunctionWorker } from '../types.ts';

export function fn<S extends AnyStep, Settings extends z.ZodObject>(
  handle: FunctionHandle<S, Settings>,
): FunctionWorker<S, Settings> {
  return {
    name: 'fn',
    settings: handle.settings,
    can: { continue: false },
    effects: handle.effects ?? 'write',
    function: handle.name,
    step: handle.step,
  };
}
