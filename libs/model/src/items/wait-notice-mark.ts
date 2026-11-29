import type { Instant, ItemId } from '../types.ts';

// The record that the owner got the notice for one stay of an item at a step that waits. One row
// for each item and stay, so a second notice for the stay is refused.
export interface WaitNoticeMark {
  readonly itemId: ItemId;

  // when the item's position became the step: the start of the stay
  readonly since: Instant;
  readonly noticedAt: Instant;
}
