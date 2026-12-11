import type { GithubPort } from '../types.ts';

// Closes each open pull request of the try and deletes its branch. A throw leaves the rest open, and
// the next call lists them again, so the server calls it again after a failure. A call for a try
// with no open pull request changes nothing.
export async function removeTryPullRequests(port: GithubPort, tryID: string): Promise<void> {
  for (const work of await port.listTryWork(tryID)) {
    await port.closeTryWork(work);
  }
}
