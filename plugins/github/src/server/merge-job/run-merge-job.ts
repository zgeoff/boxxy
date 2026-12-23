import type { Input, Settings } from '@boxxy/kit';
import type { Clock } from '@zgeoff/std';
import { match } from 'ts-pattern';
import type { mergeJob } from '../../merge-job.ts';
import type { merge } from '../../merge.ts';
import type { GithubPort } from '../types.ts';
import { pickMergeMove } from './pick-merge-move.ts';
import type { MergeResult } from './pick-merge-move.ts';

export interface MergeJobDependencies {
  readonly port: GithubPort;

  // the repos the merge job may write to, as `owner/name`
  readonly repos: readonly string[];
  readonly clock: Pick<Clock, 'now' | 'sleep'>;
}

export interface MergeJobContext {
  readonly settings: Settings<typeof mergeJob>;
  readonly signal: AbortSignal;
  readonly try: { readonly id: string } | null;

  // null for no time limit
  readonly timeoutMinutes: number | null;
}

const pollMs = 30_000;

// the wait ends this long before the recipe's timeout, so the last reading and the merge call land
// before dispatch stops the attempt
const marginMs = 60_000;

// Reads the pull request, again while a required check is pending and the deadline allows, and
// merges it when the merge rule allows. GitHub merges only at the head the merge names, so a second run for one attempt is safe.
export async function runMergeJob(
  dependencies: MergeJobDependencies,
  input: Input<typeof merge>,
  context: MergeJobContext,
): Promise<MergeResult> {
  if (context.try !== null) {
    return { outcome: 'blocked', value: { reason: 'try' } };
  }

  const ref = input.pullRequest;

  if (!dependencies.repos.includes(ref.repo)) {
    return {
      outcome: 'blocked',
      value: { reason: `the merge job may not write to the repo ${ref.repo}` },
    };
  }

  const clock = dependencies.clock;
  const startMs = clock.now();

  const deadlineMs =
    context.timeoutMinutes === null
      ? Number.POSITIVE_INFINITY
      : startMs + context.timeoutMinutes * 60_000 - marginMs;

  const firstReading = await dependencies.port.readPullRequest(ref, input.heads, input.checks);

  let move = pickMergeMove(input, firstReading);
  let nextReadingMs = startMs;

  while (move.kind === 'wait' && clock.now() < deadlineMs) {
    // timing each reading from the start, not from the last read's end, keeps a slow read from
    // pushing every later reading back
    nextReadingMs = Math.min(nextReadingMs + pollMs, deadlineMs);

    // the sleep ends early on `stop`, and never throws
    await clock.sleep(Math.max(0, nextReadingMs - clock.now()), context.signal);

    context.signal.throwIfAborted();

    const reading = await dependencies.port.readPullRequest(ref, input.heads, input.checks);

    move = pickMergeMove(input, reading);
  }

  if (move.kind !== 'merge') {
    return move.result;
  }

  // a stopped or timed-out attempt sends no merge; the merge call itself is never aborted, because
  // an aborted call leaves it unknown whether GitHub merged
  context.signal.throwIfAborted();

  const answer = await dependencies.port.merge({
    ref,
    head: move.head,
    method: context.settings.method,
    title: move.title,
  });

  return match(answer)
    .returnType<Promise<MergeResult>>()
    .with({ kind: 'merged' }, (merged) =>
      Promise.resolve({
        outcome: 'merged',
        value: { commit: merged.commit },
        touched: move.touched,
      }),
    )
    .with({ kind: 'not-mergeable' }, (refused) =>
      readRefusal(dependencies.port, input, {
        outcome: 'refused',
        value: { reason: refused.reason },
        touched: move.touched,
      }),
    )
    .with({ kind: 'head-moved' }, () => readMovedHead(dependencies.port, input))
    .exhaustive();
}

// A refusal can come from a conflict that GitHub works out only at the merge, or from another
// merge or push that landed after the read. So the second read answers, with no wait, and `refused`
// stands only when it still allows a merge.
async function readRefusal(
  port: GithubPort,
  input: Input<typeof merge>,
  refused: MergeResult,
): Promise<MergeResult> {
  const reading = await port.readPullRequest(input.pullRequest, input.heads, input.checks);

  const after = pickMergeMove(input, reading);

  return after.kind !== 'merge' && after.result.outcome !== 'blocked' ? after.result : refused;
}

// A push landed between the read and the merge, so the answer comes from a second read.
async function readMovedHead(port: GithubPort, input: Input<typeof merge>): Promise<MergeResult> {
  const reading = await port.readPullRequest(input.pullRequest, input.heads, input.checks);

  const after = pickMergeMove(input, reading);

  return after.kind === 'merge'
    ? { outcome: 'stale', value: { head: after.head }, touched: after.touched }
    : after.result;
}
