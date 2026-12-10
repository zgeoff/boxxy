import type { Usage } from '@boxxy/model';
import type { z } from 'zod';
import type { AnyProcessHandle, AnyStep, StepResult } from '../types.ts';

// what the command left when it exited on its own
export interface ProcessExit {
  readonly code: number;
  readonly stdout: string;
  readonly stderr: string;
}

export interface ProcessOutcome<S extends AnyStep> {
  readonly result: StepResult<S>;

  // the attempt's, such as the models the command called; `unavailable` when left out
  readonly usage?: Usage;
}

// The command and its parsing, which the plug-in for the tool gives.
export interface ProcessRun<S extends AnyStep, SettingsSchema extends z.ZodObject> {
  // the argv
  readonly command: (
    input: z.output<S['input']>,
    settings: z.output<SettingsSchema>,
  ) => readonly string[];

  // the command's whole environment, with nothing of the server's; `attemptTry` is null off a draft
  readonly env: (attemptTry: { readonly id: string } | null) => Readonly<Record<string, string>>;

  // reads the exit and what the command left in its folder
  readonly outcome: (folder: string, exit: ProcessExit) => Promise<ProcessOutcome<S>>;
}

// The server's `proc` worker parses the settings with the process's schema before it calls
// `command`. The input arrives already parsed by the step's schema.
export interface ProcessBody {
  readonly process: AnyProcessHandle;
  readonly run: ProcessRun<AnyStep, z.ZodObject>;
}
