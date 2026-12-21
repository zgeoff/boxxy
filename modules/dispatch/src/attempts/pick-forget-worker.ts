import type { WorkerPort } from '@boxxy/model';
import type { ForgettableAttempt } from '../types.ts';
import type { FindForgetWorker } from './types.ts';

type ForgetWorker =
  | { readonly kind: 'found'; readonly port: WorkerPort }
  | { readonly kind: 'missing'; readonly failure: string };

// The worker named on an attempt's row, or the failure to store when there is none.
export function pickForgetWorker(
  attempt: Pick<ForgettableAttempt, 'worker' | 'function'>,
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
