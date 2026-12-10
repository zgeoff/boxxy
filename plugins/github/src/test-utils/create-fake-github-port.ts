import type {
  GithubPort,
  MergeRequest,
  PullRequestReading,
  PullRequestRef,
  TryWork,
} from '../server/types.ts';

export interface FakeGithubPort {
  readonly port: GithubPort;

  // each call to the port, by method name, in order
  readonly calls: readonly string[];

  // each merge the port accepted
  readonly merges: readonly MergeRequest[];

  // the work each close took
  readonly closed: readonly TryWork[];
}

export interface FakeGithubPortState {
  // the reading of each pull request, by `owner/name#number`
  readonly pullRequests: Readonly<Record<string, PullRequestReading>>;

  // the answer to every merge of a head that matches, when GitHub refuses it
  readonly refusal: string | null;
  readonly tryWork: readonly TryWork[];
}

// The GitHub port in memory, over the readings given. A merge at the head GitHub reads answers
// `merged`, and any other head `head-moved`.
export function createFakeGithubPort(state: FakeGithubPortState): FakeGithubPort {
  const calls: string[] = [];
  const merges: MergeRequest[] = [];
  const closed: TryWork[] = [];
  const findReading = (ref: PullRequestRef) => state.pullRequests[`${ref.repo}#${ref.number}`];

  const port: GithubPort = {
    readPullRequest: (ref) => {
      calls.push('readPullRequest');

      const reading = findReading(ref);

      return Promise.resolve(
        reading ?? {
          kind: 'unreadable',
          reason: `GitHub holds no pull request ${ref.repo}#${ref.number}`,
        },
      );
    },
    merge: (request) => {
      calls.push('merge');

      if (findReading(request.ref)?.head !== request.head) {
        return Promise.resolve({ kind: 'head-moved' });
      }

      if (state.refusal !== null) {
        return Promise.resolve({ kind: 'not-mergeable', reason: state.refusal });
      }

      merges.push(request);

      return Promise.resolve({ kind: 'merged', commit: `${request.method}-of-${request.head}` });
    },
    listTryWork: (tryID) => {
      calls.push('listTryWork');

      return Promise.resolve(
        state.tryWork.filter((work) => work.branch.startsWith(`try/${tryID}/`)),
      );
    },
    closeTryWork: (work) => {
      calls.push('closeTryWork');
      closed.push(work);

      return Promise.resolve();
    },
  };

  return { port, calls, merges, closed };
}
