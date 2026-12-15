import type { contract } from '@boxxy/contract';
import type { CommandResult, ExtraCommandContext } from '@zgeoff/orpc-cli';
import { formatWatchEvent } from './format-watch-event.ts';

export interface WatchOutput {
  readonly isHuman: boolean;

  // writes one line, with its newline, as the event arrives
  readonly writeLine: (line: string) => void;

  // a signal that aborts when the person presses Ctrl-C
  readonly createInterruptSignal: () => AbortSignal;
}

// Prints one line per event of `item.watch` until the person stops it, which ends the command
// with success. A failure of the call throws, so the CLI prints it as it prints any other, and a
// stream the server ends, such as when it stops, ends the command as unavailable.
export async function runWatch(
  context: ExtraCommandContext<typeof contract>,
  output: WatchOutput,
): Promise<CommandResult> {
  if (context.values['awaiting'] !== true) {
    return {
      kind: 'usage',
      message: 'Pass --awaiting: `boxxy item watch` watches only the items that wait on a message.',
    };
  }

  const signal = output.createInterruptSignal();

  try {
    const events = await context.client.item.watch({ awaiting: true }, { signal });

    for await (const event of events) {
      const line = output.isHuman ? formatWatchEvent(event) : JSON.stringify(event);

      output.writeLine(line);
    }
  } catch (error) {
    if (!signal.aborted) {
      throw error;
    }
  }

  if (signal.aborted) {
    return { kind: 'ok', output: null };
  }

  return {
    kind: 'unavailable',
    message: 'The server ended the watch, such as when it stops. Run the command again.',
  };
}
