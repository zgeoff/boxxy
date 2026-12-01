import type { Instant, MergeReading, MergeRequest, MergeRules } from '@boxxy/model';

export interface DecideMergeInput {
  readonly observed: MergeReading;
  readonly rules: MergeRules;

  // the checks that the item's acceptance lines name, required beside the rules' and the base's
  readonly acceptanceChecks: readonly string[];

  // the merge step's time limit, from the attempt's claim, has passed
  readonly deadlinePassed: boolean;

  // the last merge request boxxy sent for the attempt, null before the first
  readonly acted: MergeRequest | null;
  readonly now: Instant;

  // a request with no answer is sent again only this long after it was marked
  readonly actRetryMinutes: number;
}
