import type { RepoTurns } from './types.ts';

// Returns a function that runs each work once every earlier work for the same repo has ended, so two
// attempts never fetch into one mirror at once.
export function makeRepoTurns(): RepoTurns {
  const tails = new Map<string, Promise<void>>();

  return (repo, work) => {
    const earlier = tails.get(repo) ?? Promise.resolve();
    const turn = runAfter(earlier, work);

    tails.set(repo, settleQuietly(turn));

    return turn;
  };
}

async function runAfter<T>(earlier: Promise<void>, work: () => Promise<T>): Promise<T> {
  await earlier;

  return work();
}

// the next turn waits for this one to end, and never sees its failure
async function settleQuietly(turn: Promise<unknown>): Promise<void> {
  await Promise.allSettled([turn]);
}
