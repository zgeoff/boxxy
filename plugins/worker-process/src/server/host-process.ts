import type { AnyProcessHandle, AnyStep, ProcessHandle } from '@boxxy/kit';
import type { ProcessBody, ProcessRun } from '@boxxy/kit/server';
import type { z } from 'zod';

export function hostProcess<S extends AnyStep, SettingsSchema extends z.ZodObject>(
  handle: ProcessHandle<S, SettingsSchema>,
  run: ProcessRun<S, SettingsSchema>,
): ProcessBody;

export function hostProcess(handle: AnyProcessHandle, run: ProcessBody['run']): ProcessBody {
  return { process: handle, run };
}
