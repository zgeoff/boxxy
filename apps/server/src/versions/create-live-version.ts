import type { Version } from '@boxxy/engine';

export interface LiveVersion {
  // null until the server loads its saved live version at start or a put passes
  readonly find: () => Version | null;
  readonly set: (version: Version) => void;
}

// The version the last passing put made live, or the saved live version that the start loaded. The
// server has none when nothing was saved or the saved version failed to load, until the next put.
export function createLiveVersion(): LiveVersion {
  let live: Version | null = null;

  return {
    find: () => live,
    set: (version) => {
      live = version;
    },
  };
}
