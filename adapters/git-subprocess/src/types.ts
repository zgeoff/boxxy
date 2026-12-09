// Takes the arguments and the folder to run in, and gives the exit code with the output and the
// errors as one text.
export type GitRunner = (
  args: readonly string[],
  folder?: string,
) => Promise<{ readonly exitCode: number; readonly output: string }>;

// Takes the arguments, and gives the exit code with the bytes git printed to stdout and the text it
// printed to stderr.
export type GitReader = (
  args: readonly string[],
) => Promise<{ readonly exitCode: number; readonly stdout: Uint8Array; readonly stderr: string }>;
