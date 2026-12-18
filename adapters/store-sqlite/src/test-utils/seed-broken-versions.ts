import type { Database } from 'bun:sqlite';

export interface BrokenVersions {
  // the saved version to break; every saved version when left out
  readonly hash?: string;
}

// A saved version whose bundle throws when it loads, as after a server upgrade removed a plug-in the
// bundle needs. No code in the repo saves such a bundle, so the seed writes the column itself.
export function seedBrokenVersions(sqlite: Database, input: BrokenVersions = {}): void {
  const bundle = new TextEncoder().encode('throw new Error("the plug-in is gone")');

  if (input.hash === undefined) {
    sqlite.query('UPDATE versions SET bundle = ?').run(bundle);

    return;
  }

  sqlite.query('UPDATE versions SET bundle = ? WHERE hash = ?').run(bundle, input.hash);
}
