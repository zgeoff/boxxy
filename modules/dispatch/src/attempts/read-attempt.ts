import invariant from 'tiny-invariant';
import type { DispatchStore, StoredAttempt } from '../types.ts';

export async function readAttempt(store: DispatchStore, attemptId: string): Promise<StoredAttempt> {
  const attempt = await store.withTransaction((transaction) => transaction.readAttempt(attemptId));

  invariant(attempt, `the store holds no attempt ${attemptId}`);

  return attempt;
}
