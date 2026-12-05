// What the CLI's `runGit` port takes and gives: the arguments and the folder to run in, and the
// exit code with the output and the errors as one text.
export type GitRunner = (
  args: readonly string[],
  folder?: string,
) => Promise<{ readonly exitCode: number; readonly output: string }>;

// What the server's rules checkout takes and gives: the arguments, and the exit code with the
// bytes git printed to stdout and the text it printed to stderr.
export type GitReader = (
  args: readonly string[],
) => Promise<{ readonly exitCode: number; readonly stdout: Uint8Array; readonly stderr: string }>;
