import type { ItemListInclude } from '@boxxy/contract';
import type { ItemListView } from '@boxxy/model';
import { buildItemRecord } from './build-item-record.ts';
import { formatInstant } from './format-instant.ts';
import { formatPosition } from './format-position.ts';

// The one-line view of an item, with the parts the caller named in `include`.
export function buildItemRow(item: ItemListView, include: readonly ItemListInclude[]) {
  return {
    ref: item.ref,
    id: item.id,
    title: item.title,
    kind: item.kind,
    repo: item.repo,
    state: item.derived.state,
    reason: 'reason' in item.derived ? item.derived.reason : null,
    position: formatPosition(item.position),
    filedAt: formatInstant(item.filedAt),
    ...(include.includes('outcome') ? { outcome: item.outcome } : {}),
    ...(include.includes('acceptance') ? { acceptance: [...item.acceptance] } : {}),
    ...(include.includes('record') ? { record: buildItemRecord(item) } : {}),
  };
}
