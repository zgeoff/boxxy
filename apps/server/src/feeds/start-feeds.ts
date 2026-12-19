import type { RunningFeed } from '@boxxy/kit/server';
import type { ServerPlugin } from '../types.ts';
import type { Deliverer } from './create-deliverer.ts';

export interface RunningFeeds {
  // Stops every feed first, then waits for the delivery in hand, so a feed delivers nothing after.
  readonly stop: () => Promise<void>;
}

// Starts each plug-in's feed with a `deliver` that names its event. A feed that throws stops the
// feeds started before it, and the throw goes on to the caller.
export async function startFeeds(
  plugins: readonly ServerPlugin[],
  deliverer: Deliverer,
  log: (line: string) => void,
): Promise<RunningFeeds> {
  const running: { readonly event: string; readonly feed: RunningFeed }[] = [];

  const stop = async (): Promise<void> => {
    const closing = deliverer.close();

    await Promise.all(
      running.map(async (entry) => {
        try {
          await entry.feed.stop();
        } catch (error) {
          const reason = Error.isError(error) ? error.message : String(error);

          log(`the feed of ${entry.event} failed to stop: ${reason}`);
        }
      }),
    );

    await closing;
  };

  for (const plugin of plugins) {
    for (const [event, feed] of Object.entries(plugin.feeds ?? {})) {
      try {
        const started = feed.start((payload) => deliverer.deliver(event, payload));

        running.push({ event, feed: started });
      } catch (error) {
        await stop();

        throw error;
      }
    }
  }

  return { stop };
}
