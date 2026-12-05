import type { ItemId, ItemKindName, ItemView, OpenItem, RepoName } from '@boxxy/model';
import { normaliseTitle } from './normalise-title.ts';

// An entry matches an open item of its own repo and kind whose title is equal after normalising.
// An entry that names no repo files in `own`, the repo of the attempt's item.
export function dedupeOpenItems(
  entries: readonly OpenItem[],
  open: readonly ItemView[],
  own: RepoName,
): { readonly file: readonly OpenItem[]; readonly matched: readonly ItemId[] } {
  const openByKey = collectOpenByKey(open);
  const matched = entries.flatMap((entry) => openByKey.get(toDedupeKey(entry, own)) ?? []);

  return { file: collectNewEntries(entries, openByKey, own), matched: [...new Set(matched)] };
}

function collectOpenByKey(open: readonly ItemView[]): Map<string, ItemId> {
  const openByKey = new Map<string, ItemId>();

  for (const item of open) {
    const key = toDedupeKey(item, item.repo);

    if (!openByKey.has(key)) {
      openByKey.set(key, item.id);
    }
  }

  return openByKey;
}

interface Titled {
  readonly kind: ItemKindName;
  readonly title: string;
  readonly repo?: RepoName;
}

function toDedupeKey(entry: Titled, own: RepoName): string {
  return JSON.stringify([entry.repo ?? own, entry.kind, normaliseTitle(entry.title)]);
}

function collectNewEntries(
  entries: readonly OpenItem[],
  openByKey: ReadonlyMap<string, ItemId>,
  own: RepoName,
): OpenItem[] {
  const seen = new Set<string>();

  const file: OpenItem[] = [];

  for (const entry of entries) {
    const key = toDedupeKey(entry, own);

    if (!openByKey.has(key) && !seen.has(key)) {
      file.push(entry);
    }

    seen.add(key);
  }

  return file;
}
