import { collectDeliveryBindings } from '@boxxy/dispatch';
import type { BindableFact, DeliveryBinding, DispatchStore } from '@boxxy/dispatch';
import type { Versions } from '@boxxy/engine';
import invariant from 'tiny-invariant';

export interface BindingsReaderDependencies {
  readonly store: DispatchStore;
  readonly findVersion: Versions['find'];
  readonly log: (line: string) => void;
}

// Reads each binding of a fact to a reporter from the version the fact's item runs on. A version that
// is saved but not loaded can load again, so a fact of one throws and holds the reporter's cursor. A
// version the store removed never comes back, so a fact of one has no bindings and the cursor passes.
export function makeBindingsReader(
  dependencies: BindingsReaderDependencies,
): (fact: BindableFact, reporter: string) => Promise<readonly DeliveryBinding[]> {
  // each reporter and removed version logged since the start
  const logged = new Set<string>();

  return async (fact, reporter) => {
    const key = fact.item;

    invariant(key !== null, `the fact ${fact.sequence} names no item`);

    const read = await dependencies.store.withTransaction(async (transaction) => ({
      item: await transaction.readItem(key),
      isSaved: await transaction.readVersionSaved(fact.version),
    }));

    invariant(read.item, `the fact ${fact.sequence} names an item the store lacks`);

    // looked up after the read, because a put can load the version while the store answers
    const version = dependencies.findVersion(fact.version);

    if (version !== null) {
      return collectDeliveryBindings({ fact, item: read.item, version, reporter });
    }

    if (read.isSaved) {
      throw new Error(`the server has not loaded the version ${fact.version}`);
    }

    const skipped = JSON.stringify([reporter, fact.version]);

    if (!logged.has(skipped)) {
      logged.add(skipped);

      dependencies.log(
        `the server no longer keeps the version ${fact.version}, so it sends the reporter ${reporter} no more of that version's facts`,
      );
    }

    return [];
  };
}
