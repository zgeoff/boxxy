import type { z } from 'zod';
import type { AnyFunctionHandle, AnyStep, FunctionHandle, StepResult } from '../types.ts';

export interface FunctionContext<SettingsSchema extends z.ZodObject> {
  // the recipe's settings
  readonly settings: z.output<SettingsSchema>;

  // aborted by `stop`, and when the recipe's timeout passes
  readonly signal: AbortSignal;
  readonly attemptId: string;

  // The try this attempt runs for, null for an item that is not on a draft. A function that writes
  // confines its writes to it, as its plug-in defines.
  readonly try: { readonly id: string } | null;
}

// The server's `fn` worker parses the input with the step's input schema before it calls `run`.
export interface FunctionBody {
  readonly function: AnyFunctionHandle;
  readonly run: (
    input: unknown,
    context: FunctionContext<z.ZodObject>,
  ) => Promise<StepResult<AnyStep>>;
}

export function hostFunction<S extends AnyStep, SettingsSchema extends z.ZodObject>(
  handle: FunctionHandle<S, SettingsSchema>,
  run: (
    input: z.output<S['input']>,
    context: FunctionContext<SettingsSchema>,
  ) => Promise<StepResult<S>>,
): FunctionBody;

export function hostFunction(handle: AnyFunctionHandle, run: FunctionBody['run']): FunctionBody {
  return { function: handle, run };
}
