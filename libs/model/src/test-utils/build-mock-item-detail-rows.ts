import type { ItemDetailRows } from '../ports/types.ts';
import { brandSchemas } from '../rows/brand-schemas.ts';
import type { ItemView } from '../types.ts';
import { buildMockV1ItemView } from './build-mock-v1-item-view.ts';

// The detail rows of a ready item with nothing else stored for it. `item` takes the fields of the
// item view to change.
export function buildMockItemDetailRows(
  overrides: Partial<Omit<ItemDetailRows, 'item'>> & { readonly item?: Partial<ItemView> } = {},
): ItemDetailRows {
  const { item, ...rest } = overrides;

  return {
    item: {
      ...buildMockV1ItemView(item),
      levers: [],
      positionSince: brandSchemas.instant.parse(0),
    },
    attempts: [],
    relations: [],
    evidence: [],
    pullRequests: [],
    shipped: [],
    notes: [],
    revisions: [],
    transcripts: [],
    ...rest,
  };
}
