import type { PutFault } from '@boxxy/engine';

// The message of a refused put. The contract's errors carry no fault list, so the message holds
// each fault as JSON, for the caller to read.
export function formatPutRefusal(subject: 'commit' | 'draft', faults: readonly PutFault[]): string {
  if (faults.some((fault) => fault.kind === 'drafts-unavailable')) {
    return 'The server refuses every draft until its configuration accepts drafts, once its host denies an evaluator the network and the filesystem.';
  }

  const count = faults.length === 1 ? '1 fault' : `${faults.length} faults`;

  return `The ${subject} has ${count}: ${JSON.stringify(faults)}`;
}
