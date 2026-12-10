import type { ItemVersion } from '@boxxy/model';

// the hash of the version an item runs on now: its pinned version, or else the live one
export function getVersionHash(version: ItemVersion, live: string): string {
  return version.kind === 'pinned' ? version.version : live;
}
