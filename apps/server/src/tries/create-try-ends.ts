import type { DispatchStore } from '@boxxy/dispatch';
import { describeThrown } from '@boxxy/engine';
import type { ServerPlugin } from '../types.ts';

export interface TryEndsDependencies {
  readonly store: DispatchStore;
  readonly plugins: readonly ServerPlugin[];

  // one line, for an `endTry` that threw
  readonly log: (line: string) => void;
}

export interface TryEnds {
  // follows the try until its item ends
  readonly add: (tryID: string, item: string) => void;

  // Calls each plug-in's `endTry` for each try whose item has ended with no attempt still open, so
  // dispatch has stopped each of the item's attempts through its worker first. A plug-in whose
  // `endTry` throws is called again on the next pass, and holds up no other plug-in.
  readonly runPass: () => Promise<void>;
}

interface FollowedTry {
  readonly item: string;

  // the plug-ins whose `endTry` has not yet returned for the try
  readonly pending: Set<ServerPlugin>;
}

// The tries the server follows, in its memory. A restart forgets every try, as it forgets every
// draft, so the work of a try whose item ends after a restart stays where its workers wrote it.
export function createTryEnds(dependencies: TryEndsDependencies): TryEnds {
  const followed = new Map<string, FollowedTry>();

  const ending = dependencies.plugins.filter((plugin) => plugin.endTry !== undefined);

  const runTryEnd = async (tryID: string, followedTry: FollowedTry): Promise<void> => {
    for (const plugin of followedTry.pending) {
      try {
        await plugin.endTry?.(tryID);

        followedTry.pending.delete(plugin);
      } catch (error) {
        dependencies.log(
          `the end of the try ${tryID} in the plug-in ${plugin.plugin.name} failed: ${describeThrown(error)}`,
        );
      }
    }

    if (followedTry.pending.size === 0) {
      followed.delete(tryID);
    }
  };

  return {
    add: (tryID, item) => {
      followed.set(tryID, { item, pending: new Set(ending) });
    },

    runPass: async () => {
      for (const [tryID, followedTry] of followed) {
        const stopped = await dependencies.store.withTransaction(async (transaction) => {
          const item = await transaction.readItem(followedTry.item);
          const open = await transaction.readOpenAttempts(followedTry.item);

          return item?.ended !== null && open.length === 0;
        });

        if (stopped) {
          await runTryEnd(tryID, followedTry);
        }
      }
    },
  };
}
