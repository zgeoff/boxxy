import type { Input } from '@boxxy/kit';
import type { FunctionResult } from '@boxxy/kit/server';
import type { merge } from '../../merge.ts';
import type { PullRequestReading, Unreadable } from '../types.ts';

export type MergeResult = FunctionResult<typeof merge>;

export type MergeMove =
  | { readonly kind: 'answer'; readonly result: MergeResult }

  // a required check is pending or has no run; `result` is the answer once the wait ends
  | { readonly kind: 'wait'; readonly result: MergeResult }
  | {
      readonly kind: 'merge';
      readonly head: string;
      readonly title: string;
      readonly touched: readonly string[];
    };

// The merge rule. A merge needs the pull request open, its head equal to every head in `heads`, no
// conflict, and every required check green at that head: the input's and the base branch's.
// GitHub's `unknown` mergeable state lets the merge go ahead, because GitHub refuses a conflict.
export function pickMergeMove(
  input: Input<typeof merge>,
  reading: PullRequestReading | Unreadable,
): MergeMove {
  if (reading.kind === 'unreadable') {
    return { kind: 'answer', result: { outcome: 'blocked', value: { reason: reading.reason } } };
  }

  const touched = [`github:pull_request:${reading.githubID}`];
  const isAtEveryHead = input.heads.every((head) => head === reading.head);

  const toAnswer = (result: MergeResult): MergeMove => ({
    kind: 'answer',
    result: { ...result, touched },
  });

  if (reading.state === 'merged') {
    return isAtEveryHead
      ? toAnswer({ outcome: 'merged', value: { commit: reading.mergeCommit } })
      : toAnswer({ outcome: 'stale', value: { head: reading.head } });
  }

  if (reading.state === 'closed') {
    return toAnswer({ outcome: 'closed', value: {} });
  }

  if (reading.state === 'moved' || !isAtEveryHead) {
    return toAnswer({ outcome: 'stale', value: { head: reading.head } });
  }

  if (reading.mergeable === 'conflict') {
    return toAnswer({ outcome: 'repair', value: { cause: 'conflict', failed: [] } });
  }

  const required = [...new Set([...input.checks, ...reading.baseRequired])];
  const failed = required.filter((name) => reading.checks[name] === 'failure');

  if (failed.length > 0) {
    return toAnswer({ outcome: 'repair', value: { cause: 'checks-red', failed } });
  }

  // a check with no run, one still going, or one that ended neither green nor red
  const pending = required.filter((name) => reading.checks[name] !== 'success');
  const isRunning = required.some((name) => (reading.checks[name] ?? 'pending') === 'pending');

  if (pending.length > 0) {
    const stalled: MergeResult = { outcome: 'stalled', value: { pending }, touched };

    return isRunning ? { kind: 'wait', result: stalled } : { kind: 'answer', result: stalled };
  }

  return { kind: 'merge', head: reading.head, title: reading.title, touched };
}
