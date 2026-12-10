import { isDeepStrictEqual } from 'node:util';
import type { ItemEdited } from '@boxxy/model';
import type { DispatchStore, ItemEdit, StoredItem } from '../types.ts';
import { getVersionHash } from '../utils/get-version-hash.ts';

export interface EditItemInput extends ItemEdit {
  readonly store: DispatchStore;

  // the hash of the live version
  readonly live: string;

  // ms since the epoch
  readonly now: number;
}

export type Edited =
  | { readonly kind: 'edited'; readonly changed: ItemEdited['changed'] }
  | { readonly kind: 'not-found' }
  | { readonly kind: 'ended' };

// One store transaction: the parts of the item the edit changes, a change on the item, so the
// refresh loop evaluates it again and computes its runs' sort keys from the edited fields, and
// `item.edited`. An edit that changes nothing writes nothing.
export function editItem(input: EditItemInput): Promise<Edited> {
  const { store, live, now, ...edit } = input;

  return store.withTransaction(async (transaction) => {
    const item = await transaction.readItem(edit.key);

    if (item === null) {
      return { kind: 'not-found' };
    }

    if (item.ended !== null) {
      return { kind: 'ended' };
    }

    const changed = collectChangedParts(item, edit);

    if (changed.length === 0) {
      return { kind: 'edited', changed };
    }

    await transaction.writeFact({
      fact: {
        type: 'item.edited',
        item: item.key,
        version: getVersionHash(item.version, live),
        try: item.try !== null,
        changed,
      },
      at: now,
    });

    await transaction.writeItemEdit(edit);

    return { kind: 'edited', changed };
  });
}

type ItemPart = ItemEdited['changed'][number];

function collectChangedParts(item: StoredItem, edit: ItemEdit): ItemPart[] {
  const parts: [ItemPart, unknown, unknown][] = [
    ['title', edit.title, item.title],
    ['body', edit.body, item.body],
    ['fields', edit.fields, item.fields],
  ];

  return parts
    .filter(([, next, current]) => next !== undefined && !isDeepStrictEqual(next, current))
    .map(([part]) => part);
}
