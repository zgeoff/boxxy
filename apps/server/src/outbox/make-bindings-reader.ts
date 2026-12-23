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

    const item = await dependencies.store.withTransaction((transaction) =>
      transaction.readItem(key),
    );

    invariant(item, `the fact ${fact.sequence} names an item the store lacks`);

    const version = dependencies.findVersion(fact.version);

    if (version !== null) {
      return collectDeliveryBindings({ fact, item, version, reporter });
    }

    const isSaved = await dependencies.store.withTransaction((transaction) =>
      transaction.readVersionSaved(fact.version),
    );

    if (isSaved) {
      throw new Error(`the server has not loaded the version ${fact.version}`);
    }

    const skipped = JSON.stringify([reporter, fact.version]);

    if (!logged.has(skipped)) {
      logged.add(skipped);

      dependencies.log(
        `the reporter ${reporter} is sent none of the facts of the version ${fact.version}, which the server no longer keeps`,
      );
    }

    return [];
  };
}
