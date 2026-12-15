import type { EvaluationVerdict, Intent } from '@boxxy/engine';
import type { HistoryEntry } from '@boxxy/model';
import type { GoingKey, ItemCopy } from '../types.ts';

export interface SessionHoldInput {
  // null for an item that copies no past item
  readonly copy: ItemCopy | null;
  readonly history: readonly HistoryEntry[];
  readonly going: readonly GoingKey[];
  readonly intents: readonly Intent[];
}

// The hold of a copy whose wanted start continues a run that the copy holds only from the past
// item's history: that session's files stay with the past item, so the start would run on a fresh
// session. Null when every wanted start continues a run of the copy's own, or none.
export function findSessionHold(input: SessionHoldInput): EvaluationVerdict | null {
  const copy = input.copy;

  if (copy === null) {
    return null;
  }

  for (const intent of input.intents) {
    if (intent.kind !== 'start' || intent.state !== 'wanted' || intent.continues === null) {
      continue;
    }

    const continues = intent.continues;
    const isGoing = input.going.some((going) => going.key === continues);

    const newest = input.history.findLast(
      (entry) => entry.kind === 'attempt' && entry.key === continues,
    );

    if (!isGoing && newest !== undefined && newest.sequence <= copy.through) {
      return {
        kind: 'hold',
        reason: `${intent.key} continues ${continues}'s session, which the copy can't carry`,
        key: null,
      };
    }
  }

  return null;
}
