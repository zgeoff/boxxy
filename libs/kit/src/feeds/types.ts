// The server's side of an event. A plug-in's `/server` entry gives one feed per event its
// declaration holds, and the server starts it.
export interface Feed {
  // Called once, when the server starts. It returns without waiting for the outside system, and a
  // throw stops the server from starting.
  readonly start: (deliver: (payload: unknown) => Promise<Delivered>) => RunningFeed;
}

export interface RunningFeed {
  // after it resolves, the feed delivers nothing
  readonly stop: () => Promise<void>;
}

// `filed`: every source on the event has run, and `items` holds the keys that are new. `retry`: the
// same payload can pass later. `refused`: the same payload fails again until the deployment or the
// plug-in changes.
export type Delivered =
  | { readonly kind: 'filed'; readonly items: readonly string[] }
  | { readonly kind: 'retry'; readonly reason: string }
  | { readonly kind: 'refused'; readonly reason: string };
