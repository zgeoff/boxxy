import type { Input, Settings } from '@boxxy/kit';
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
}

export interface MergeJobContext {
  readonly settings: Settings<typeof mergeJob>;
  readonly try: { readonly id: string } | null;
}

// Reads the pull request and merges it when the merge rule allows. A try, or a repo outside
// `repos`, answers `blocked` before any call to GitHub. GitHub merges only at the head the merge
// names, so a second run for one attempt is safe.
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

  const reading = await dependencies.port.readPullRequest(ref);

  const move = pickMergeMove(input, reading);

  if (move.kind === 'answer') {
    return move.result;
  }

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
      Promise.resolve({
        outcome: 'refused',
        value: { reason: refused.reason },
        touched: move.touched,
      }),
    )
    .with({ kind: 'head-moved' }, () => readMovedHead(dependencies.port, input))
    .exhaustive();
}

// A push landed between the read and the merge, so the answer comes from a second read.
async function readMovedHead(port: GithubPort, input: Input<typeof merge>): Promise<MergeResult> {
  const reading = await port.readPullRequest(input.pullRequest);

  const after = pickMergeMove(input, reading);

  return after.kind === 'answer'
    ? after.result
    : { outcome: 'stale', value: { head: after.head }, touched: after.touched };
}
