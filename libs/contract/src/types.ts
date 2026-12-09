// `write` for every call that changes state. Middleware reads it to tell a read from a write.
export type Effect = 'read' | 'write';

// Picks the CLI's exit code for a declared error.
export type ErrorFamily = 'refused' | 'usage' | 'unavailable' | 'bug';

// A refusal: the CLI prints it to stderr as `{ "error": { … } }`, never as an output.
export interface DeclaredError {
  // stable; a caller may branch on it
  readonly code: string;

  // one sentence
  readonly message: string;

  // a command the caller can run as it is written
  readonly next: string;
  readonly family: ErrorFamily;

  // set when the error points at a line of the deployment
  readonly file?: string;
  readonly line?: number;
}

export interface ProcedureInfo {
  readonly effect: Effect;

  // The CLI runs the procedure itself, and the server serves no handler for it.
  readonly localOnly: boolean;
}
