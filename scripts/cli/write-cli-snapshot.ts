import { buildBoxxyCLISnapshot } from '../../apps/cli/src/commands/build-boxxy-cli-snapshot.ts';

export const cliSnapshotURL = new URL('../../apps/cli/cli.json', import.meta.url);

export async function writeCLISnapshot(): Promise<void> {
  await Bun.write(cliSnapshotURL, buildBoxxyCLISnapshot());
}

if (import.meta.main) {
  await writeCLISnapshot();
}
