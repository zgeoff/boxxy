import type { ItemWrite, StoreTransaction } from '../types.ts';

export interface FilingWrite {
  readonly item: ItemWrite;

  // the hash of the version the item runs on
  readonly version: string;
}

// The one write of `item.filed`: the fact, with the flow the item type's route picked, and the item,
// stored stale so the refresh loop evaluates it.
export async function writeFiling(
  transaction: StoreTransaction,
  filing: FilingWrite,
): Promise<void> {
  const item = filing.item;

  await transaction.writeFact({
    fact: {
      type: 'item.filed',
      item: item.key,
      version: filing.version,
      try: item.try !== null,
      itemType: item.type,
      flow: item.flow,
      filedBy: item.filedBy,
      runsOn: item.version.kind === 'live' ? 'live' : 'draft',
      copyOf: item.copy?.from ?? null,
    },
    at: item.filedAt,
  });

  await transaction.writeItem(item);
}
