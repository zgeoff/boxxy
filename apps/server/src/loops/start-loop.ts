import { describeThrown } from '@boxxy/engine';
import type { Clock } from '@zgeoff/std';

export interface Loop {
  readonly name: string;

  // throws only for a failure the pass couldn't carry on past
  readonly runPass: () => Promise<void>;

  // the time between the end of one pass and the start of the next
  readonly intervalMs: number;
}

// Runs the loop's passes one at a time, each one interval after the last ends, and logs a pass that
// throws. Returns a stop that waits for the pass in flight.
export function startLoop(
  loop: Loop,
  clock: Clock,
  log: (line: string) => void,
): () => Promise<void> {
  let stopping = false;
  let inFlight: Promise<void> = Promise.resolve();

  const runPass = async (): Promise<void> => {
    try {
      await loop.runPass();
    } catch (error) {
      log(`a pass of the ${loop.name} failed: ${describeThrown(error)}`);
    }

    if (!stopping) {
      cancel = clock.schedule(startPass, loop.intervalMs);
    }
  };

  const startPass = (): void => {
    inFlight = runPass();
  };

  let cancel = clock.schedule(startPass, 0);

  return async () => {
    stopping = true;

    cancel();

    await inFlight;
  };
}
