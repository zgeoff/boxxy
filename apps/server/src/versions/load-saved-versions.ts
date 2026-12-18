import type { DispatchStore } from '@boxxy/dispatch';
import type { VersionsReload } from '@boxxy/versions';
import type { LiveVersion } from './create-live-version.ts';

export interface SavedVersionsDependencies {
  readonly store: DispatchStore;
  readonly versions: VersionsReload;
  readonly live: LiveVersion;

  // the names of the hosted reporters, whose facts still need the versions they were decided under
  readonly reporters: readonly string[];

  // one line, for a version that did not load
  readonly log: (line: string) => void;
}

// Loads again each saved version that the store keeps, then removes the rest. Run it once at start,
// and remove no version at any other time, so nothing removes a version that is about to be used.
export async function loadSavedVersions(dependencies: SavedVersionsDependencies): Promise<void> {
  const kept = await dependencies.store.withTransaction((transaction) =>
    transaction.readKeptVersions(dependencies.reporters),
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

  await dependencies.store.withTransaction((transaction) =>
    transaction.removeUnusedVersions(dependencies.reporters),
  );
}
