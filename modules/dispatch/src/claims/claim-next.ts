import { match } from 'ts-pattern';
import type { Claimed, DispatchStore, Policy } from '../types.ts';
import { pickClaim } from './pick-claim.ts';

export interface ClaimNextInput {
  readonly store: DispatchStore;
  readonly policy: Policy;

  // ms since the epoch
  readonly now: number;
}

// One store transaction: it reads the wanted runs and the seats held, and for the run it picks,
// writes the attempt and its seats, removes the wanted run and counts a change on the item.
export function claimNext(input: ClaimNextInput): Promise<Claimed> {
  return input.store.withTransaction(async (transaction) => {
    const pick = pickClaim({
      policy: input.policy,
      runs: await transaction.readWantedRuns(),
      seatCounts: await transaction.readSeatCounts(),
      backoffs: await transaction.readPoolBackoffs(),
      now: input.now,
    });

    return match(pick)
      .returnType<Promise<Claimed>>()
      .with({ kind: 'none' }, (none) => Promise.resolve(none))
      .with({ kind: 'claim' }, async (claim) => ({
        kind: 'claimed',
        attemptId: await transaction.writeClaim({
          run: claim.run,
          seats: claim.seats,
          claimedAt: input.now,
        }),
        item: claim.run.item,
        key: claim.run.key,
        pool: claim.pool,
      }))
      .exhaustive();
  });
}
