import type { Version } from '@boxxy/engine';

export interface LiveVersion {
  // null until the first passing put after the server starts
  readonly find: () => Version | null;
  readonly set: (version: Version) => void;
}

// The version the last passing put made live. Versions live only in the server's memory, so a
// restart leaves the server with none until the next put.
export function createLiveVersion(): LiveVersion {
  let live: Version | null = null;

  return {
    find: () => live,
    set: (version) => {
      live = version;
    },
  };
}
