import type { WorkerPort } from '@boxxy/model';
import type { ForgettableAttempt } from '../types.ts';

// the worker the claim named and the function or process its recipe runs; null for a worker no
// plug-in hosts
export type FindForgetWorker = (worker: string, runs: string | null) => WorkerPort | null;

export type ForgetWorker =
  | { readonly kind: 'found'; readonly port: WorkerPort }
  | { readonly kind: 'missing'; readonly failure: string };

// The worker to forget the attempt with, or the failure to store when there is none.
export function pickForgetWorker(
  attempt: ForgettableAttempt,
  findWorker: FindForgetWorker,
): ForgetWorker {
  if (attempt.worker === null) {
    return { kind: 'missing', failure: 'the store holds no worker for the attempt' };
  }

  const port = findWorker(attempt.worker, attempt.function);

  return port === null
    ? { kind: 'missing', failure: `no plug-in hosts the worker ${attempt.worker}` }
    : { kind: 'found', port };
}
