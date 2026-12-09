import { buildContractSnapshot } from '../../libs/contract/src/build-contract-snapshot.ts';

export const contractSnapshotURL = new URL('../../libs/contract/contract.json', import.meta.url);

export async function writeContractSnapshot(): Promise<void> {
  await Bun.write(contractSnapshotURL, buildContractSnapshot());
}

if (import.meta.main) {
  await writeContractSnapshot();
}
