import type { DispatchStore } from '@boxxy/dispatch';
import type { VersionsReload } from '@boxxy/versions';
import type { LiveVersion } from './create-live-version.ts';

export interface SavedVersionsDependencies {
  readonly store: DispatchStore;
  readonly versions: VersionsReload;
  readonly live: LiveVersion;

  // one line, for a version that did not load
  readonly log: (line: string) => void;
}

// Loads again the saved live version and each saved version that an open attempt was claimed under,
// then removes each saved version that nothing uses. Run it once at start, and remove no version at
// any other time, so nothing removes a version that is about to be used.
export async function loadSavedVersions(dependencies: SavedVersionsDependencies): Promise<void> {
  const kept = await dependencies.store.withTransaction((transaction) =>
    transaction.readKeptVersions(),
  );

  const reloaded = await dependencies.versions.reload({
    saved: kept.map((each) => each.version),
    liveHash: kept.find((each) => each.live)?.version.hash ?? null,
  });

  for (const failure of reloaded.failures) {
    dependencies.log(`the saved version ${failure.hash} did not load: ${failure.reason}`);
  }

  if (reloaded.live !== null) {
    dependencies.live.set(reloaded.live);
  }

  await dependencies.store.withTransaction((transaction) => transaction.removeUnusedVersions());
}
