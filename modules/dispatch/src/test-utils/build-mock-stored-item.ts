import type { StoredItem } from '../types.ts';

export function buildMockStoredItem(overrides: Partial<StoredItem> = {}): StoredItem {
  return {
    key: 'bx-1',
    type: 'bug',
    title: 'Fix the parser',
    body: null,
    fields: { repo: 'acme/web' },
    version: { kind: 'live' },
    flow: 'fix',
    filedBy: { by: 'person', who: 'owner' },
    try: null,
    filedAt: 1000,
    copy: null,
    ended: null,
    ...overrides,
  };
}
