import { collectDeliveryBindings } from '@boxxy/dispatch';
import type { BindableFact, DeliveryBinding, DispatchStore } from '@boxxy/dispatch';
import type { Versions } from '@boxxy/engine';
import invariant from 'tiny-invariant';

// Reads each binding of a fact to a reporter from the version the fact's item runs on. It throws when
// the server has not loaded that version, such as an old version that nothing used at the last
// start, so the reporter's cursor waits before the fact until a put loads the version again.
export function makeBindingsReader(
  store: DispatchStore,
  findVersion: Versions['find'],
): (fact: BindableFact, reporter: string) => Promise<readonly DeliveryBinding[]> {
  return async (fact, reporter) => {
    const key = fact.item;

    invariant(key !== null, `the fact ${fact.sequence} names no item`);

    const item = await store.withTransaction((transaction) => transaction.readItem(key));

    invariant(item, `the fact ${fact.sequence} names an item the store lacks`);

    const version = findVersion(fact.version);

    if (version === null) {
      throw new Error(`the server no longer keeps the version ${fact.version}`);
    }

    return collectDeliveryBindings({ fact, item, version, reporter });
  };
}
