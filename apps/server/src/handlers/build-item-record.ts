import type { ItemListView } from '@boxxy/model';
import { formatInstant } from './format-instant.ts';

// The stored state of an item, which the short views leave out, with every time as an ISO string.
export function buildItemRecord(item: ItemListView) {
  return {
    derived: item.derived,
    position: item.position,
    fields: item.fields,
    labels: [...item.labels],
    foundInAttempt: item.foundInAttempt,
    filedBy: item.filedBy,
    closedAt: item.closedAt === null ? null : formatInstant(item.closedAt),
    closeReason: item.closeReason,
    keptSession:
      item.keptSession === null
        ? null
        : { ...item.keptSession, keptAt: formatInstant(item.keptSession.keptAt) },
  };
}
