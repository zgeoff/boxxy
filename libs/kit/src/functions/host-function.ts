import type { Touched } from '@boxxy/model';
import type { z } from 'zod';
import type { AnyFunctionHandle, AnyStep, FunctionHandle, StepResult } from '../types.ts';

export interface FunctionContext<SettingsSchema extends z.ZodObject> {
  // the recipe's settings
  readonly settings: z.output<SettingsSchema>;

  // aborted by `stop`, and when the recipe's timeout passes
  readonly signal: AbortSignal;
  readonly attemptId: string;

  // the recipe's timeout, counted from the attempt's start; null for no time limit
  readonly timeoutMinutes: number | null;

  // The try this attempt runs for, null for an item that is not on a draft. A function that writes
  // confines its writes to it, as its plug-in defines.
  readonly try: { readonly id: string } | null;
}

// An outcome with its value, and the outside things the function touched, when it can tell.
export type FunctionResult<S extends AnyStep> = StepResult<S> & { readonly touched?: Touched };

// The engine parses the input with the step's input schema before the start, and the server's `fn`
// worker hands `run` that parsed input, and parses the settings with the function's schema.
export interface FunctionBody {
  readonly function: AnyFunctionHandle;
  readonly run: (
    input: unknown,
    context: FunctionContext<z.ZodObject>,
  ) => Promise<FunctionResult<AnyStep>>;
}

export function hostFunction<S extends AnyStep, SettingsSchema extends z.ZodObject>(
  handle: FunctionHandle<S, SettingsSchema>,
  run: (
    input: z.output<S['input']>,
    context: FunctionContext<SettingsSchema>,
  ) => Promise<FunctionResult<S>>,
): FunctionBody;

export function hostFunction(handle: AnyFunctionHandle, run: FunctionBody['run']): FunctionBody {
  return { function: handle, run };
}
