import type { GithubPort } from '../types.ts';

// A throw leaves the rest of the try's pull requests and branches, and the next call lists them
// again, so the server calls it again after a failure.
export async function removeTryWrites(port: GithubPort, tryID: string): Promise<void> {
  for (const work of await port.listTryWork(tryID)) {
    await port.closeTryWork(work);
  }

  for (const branch of await port.listTryBranches(tryID)) {
    await port.removeTryBranch(branch);
  }
}
