import type { contract } from '@boxxy/contract';
import type { CommandResult, ExtraCommandContext } from '@zgeoff/orpc-cli';
import type { BoxxyClient } from '../types.ts';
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
  const input = readWatchInput(context.values);

  if (input.kind === 'usage') {
    return input;
  }

  const signal = output.createInterruptSignal();

  try {
    const events = await context.client.item.watch(input.input, { signal });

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

type WatchInput =
  | { readonly kind: 'usage'; readonly message: string }
  | { readonly kind: 'input'; readonly input: Parameters<BoxxyClient['item']['watch']>[0] };

function readWatchInput(values: Readonly<Record<string, unknown>>): WatchInput {
  const isAwaiting = values['awaiting'] === true;
  const isEnded = values['ended'] === true;
  const since = values['since'];

  if (isAwaiting === isEnded) {
    return {
      kind: 'usage',
      message:
        'Pass --awaiting to watch the items that wait on a message, or --ended to watch the items that end, and not both.',
    };
  }

  if (!isEnded) {
    return since === undefined
      ? { kind: 'input', input: { awaiting: true } }
      : { kind: 'usage', message: 'Pass --since with --ended only.' };
  }

  if (since === undefined) {
    return { kind: 'input', input: { ended: true } };
  }

  const number = Number(since);

  if (!Number.isInteger(number) || number < 0) {
    return { kind: 'usage', message: 'Pass --since a record sequence: a whole number, 0 or more.' };
  }

  return { kind: 'input', input: { ended: true, since: number } };
}
