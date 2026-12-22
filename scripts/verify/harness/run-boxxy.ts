import { cliPath, ownerToken } from './constants.ts';

export interface CommandResult {
  readonly exitCode: number;
  readonly stdout: string;
  readonly stderr: string;
}

// runs argv as a process, as wringer's exec does for a registry's command
export type Exec = (argv: readonly string[]) => Promise<CommandResult>;

// Runs the real `boxxy` CLI as a process with the words given, as the owner of the local server at
// the URL, in the working tree given, or else in the current folder.
export function runBoxxy(
  exec: Exec,
  url: string,
  words: readonly string[],
  workingTree?: string,
): Promise<CommandResult> {
  return exec([
    'env',
    `BOXXY_URL=${url}`,
    `BOXXY_TOKEN=${ownerToken}`,
    process.execPath,
    ...(workingTree === undefined ? [] : ['--cwd', workingTree]),
    cliPath,
    ...words,
  ]);
}

// When to press Ctrl-C: once the command has printed at least `untilEvents` lines, or else `forMs`
// after it can take a Ctrl-C. Lines that arrive together can take the output past `untilEvents`.
export interface WatchLimits {
  readonly forMs: number;
  readonly untilEvents?: number | undefined;
}

// Runs `boxxy item watch` with the flags given, as the owner, until a limit.
export function runBoxxyWatch(
  url: string,
  limits: WatchLimits,
  flags: readonly string[],
  signal: AbortSignal,
): Promise<CommandResult> {
  return runUntilInterrupt(
    [process.execPath, cliPath, 'item', 'watch', ...flags],
    { BOXXY_URL: url, BOXXY_TOKEN: ownerToken },
    limits,
    signal,
  );
}

// Runs argv as a process until a limit, then presses Ctrl-C, as a person ends a watch, and returns
// what it printed. The signal kills a process that outlives it.
export async function runUntilInterrupt(
  argv: readonly string[],
  env: Readonly<Record<string, string>>,
  limits: WatchLimits,
  signal: AbortSignal,
): Promise<CommandResult> {
  signal.throwIfAborted();

  const command = Bun.spawn([...argv], {
    env: { ...process.env, ...env },
    stdout: 'pipe',
    stderr: 'pipe',
    signal,
  });

  const state = { isInterrupted: false };

  // the CLI catches one Ctrl-C only, and a second one ends it with 130
  const interrupt = (): void => {
    if (!state.isInterrupted) {
      state.isInterrupted = true;

      command.kill('SIGINT');
    }
  };

  const readLines = async (): Promise<string> => {
    const decoder = new TextDecoder();

    let text = '';

    for await (const chunk of command.stdout) {
      text += decoder.decode(chunk, { stream: true });

      // the CLI ends each event's line with a newline
      if (limits.untilEvents !== undefined && text.split('\n').length > limits.untilEvents) {
        interrupt();
      }
    }

    return text + decoder.decode();
  };

  const output = Promise.all([command.exited, readLines(), new Response(command.stderr).text()]);

  // On a loaded host the CLI can take longer than the whole watch to start, and a Ctrl-C before
  // the watch catches it ends the CLI with 130 and no events.
  await waitForInterruptHandler(command);

  const deadline = setTimeout(interrupt, limits.forMs);

  const [exitCode, stdout, stderr] = await output.finally(() => {
    clearTimeout(deadline);
  });

  signal.throwIfAborted();

  return { exitCode, stdout, stderr };
}

const interruptPollMs = 20;

// SIGINT is signal 2, so bit 1 of the caught-signal mask in `/proc/<pid>/status`.
const interruptBit = 1n << 1n;

// Waits until the process catches SIGINT, or exits. Where `/proc` is missing, such as on macOS, it
// returns at once, and the watch's time counts from the spawn.
async function waitForInterruptHandler(command: Bun.Subprocess): Promise<void> {
  while (command.exitCode === null && command.signalCode === null) {
    const mask = await readCaughtSignals(command.pid);

    if (mask === null || (mask & interruptBit) !== 0n) {
      return;
    }

    await Bun.sleep(interruptPollMs);
  }
}

// the process's caught-signal mask, or null when the host has no `/proc` or the process is gone
async function readCaughtSignals(pid: number): Promise<bigint | null> {
  try {
    const status = await Bun.file(`/proc/${pid}/status`).text();

    const caught = /^SigCgt:\s*(?<mask>[0-9a-f]+)$/mu.exec(status)?.groups?.['mask'];

    return caught === undefined ? null : BigInt(`0x${caught}`);
  } catch {
    return null;
  }
}

// The signal kills the process, and then the call throws its reason. Bun.spawn throws a bare
// AbortError on a signal that has already ended, so the call checks the signal first.
export async function spawnCommand(
  argv: readonly string[],
  signal?: AbortSignal,
): Promise<CommandResult> {
  signal?.throwIfAborted();

  const command = Bun.spawn([...argv], {
    stdout: 'pipe',
    stderr: 'pipe',
    ...(signal === undefined ? {} : { signal }),
  });

  const [exitCode, stdout, stderr] = await Promise.all([
    command.exited,
    new Response(command.stdout).text(),
    new Response(command.stderr).text(),
  ]);

  signal?.throwIfAborted();

  return { exitCode, stdout, stderr };
}
