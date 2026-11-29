import type { ItemListAnswer } from '@boxxy/contract';
import invariant from 'tiny-invariant';

// The page that `item list` prints: each row with the stored state of its item in place of the
// short view's `state`, `reason` and `position`.
export function toListedItems(answer: ItemListAnswer) {
  return {
    items: answer.items.map((row) => {
      const { state: _state, reason: _reason, position: _position, record, ...rest } = row;

      invariant(record !== undefined, 'item list asks for the record');

      return { ...rest, ...record };
    }),
    next: answer.next,
  };
}
