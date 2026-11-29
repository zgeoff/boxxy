import type { ItemGetAnswer } from '@boxxy/contract';
import invariant from 'tiny-invariant';

// The whole item that `item show` prints: the stored state and every attempt summary in place of
// the short view's `state`, `reason`, `position`, `latestNote` and `more`, with the attempts oldest
// first.
export function toShownItem(answer: ItemGetAnswer) {
  const item = answer.item;

  invariant(answer.record !== undefined, 'item show asks for the record');

  const { attempts, ...structure } = answer.record;

  return {
    item: {
      ref: item.ref,
      id: item.id,
      kind: item.kind,
      repo: item.repo,
      title: item.title,
      outcome: item.outcome,
      body: item.body,
      acceptance: item.acceptance,
      filedAt: item.filedAt,
      ...structure,
    },
    notes: answer.notes,
    attempts,
    relations: answer.relations,
    evidence: answer.evidence,
    pullRequests: answer.pullRequests,
    revisions: answer.revisions,
  };
}
