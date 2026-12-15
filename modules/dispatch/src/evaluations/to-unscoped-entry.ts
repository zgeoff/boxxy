import type { HistoryEntry } from '@boxxy/model';
import { toUnscopedKey } from './to-unscoped-key.ts';

// A history entry as the flow wrote its key. Only a filing key is scoped: a step's, a report's and a
// retry's keys are stored as the flow wrote them, even when they start with the try id.
export function toUnscopedEntry(tryID: string | null, entry: HistoryEntry): HistoryEntry {
  return entry.kind === 'filed-item-ended'
    ? { ...entry, key: toUnscopedKey(tryID, entry.key) }
    : entry;
}
