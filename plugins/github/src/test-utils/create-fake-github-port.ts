import type {
  GithubPort,
  MergeRequest,
  PullRequestReading,
  PullRequestRef,
  TryBranch,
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

  // each branch a delete took
  readonly removed: readonly TryBranch[];
}

export interface FakeGithubPortState {
  // the reading of each pull request, by `owner/name#number`
  readonly pullRequests: Readonly<Record<string, PullRequestReading>>;

  // the answer to every merge of a head that matches, when GitHub refuses it
  readonly refusal: string | null;
  readonly tryWork: readonly TryWork[];

  // every branch under `try/`, each pull request's in `tryWork` too; a close or a delete removes it
  readonly tryBranches?: readonly TryBranch[];

  // the readings that replace those in `pullRequests` once a merge was asked, as GitHub works out
  // a head's mergeable state when a merge asks for it
  readonly readingsAfterMerge?: Readonly<Record<string, PullRequestReading>>;

  // the readings that each later read takes in turn, after the first read took the one in
  // `pullRequests`; the last one stays
  readonly laterReadings?: Readonly<Record<string, readonly PullRequestReading[]>>;
}

// The GitHub port in memory, over the readings given. An open reading at a head other than every
// head asked for reads `moved`. A merge at the head GitHub reads answers `merged`, and any other
// head `head-moved`.
export function createFakeGithubPort(state: FakeGithubPortState): FakeGithubPort {
  const calls: string[] = [];
  const merges: MergeRequest[] = [];
  const closed: TryWork[] = [];
  const removed: TryBranch[] = [];

  const isGone = (branch: TryBranch) =>
    [...closed.map((work) => ({ repo: work.ref.repo, branch: work.branch })), ...removed].some(
      (gone) => gone.repo === branch.repo && gone.branch === branch.branch,
    );

  const readCounts = new Map<string, number>();

  const findReading = (ref: PullRequestRef) => {
    const key = `${ref.repo}#${ref.number}`;
    const after = calls.includes('merge') ? state.readingsAfterMerge?.[key] : undefined;
    const later = state.laterReadings?.[key] ?? [];

    // -1 before the second read, which reads `pullRequests`
    const laterIndex = Math.min((readCounts.get(key) ?? 0) - 2, later.length - 1);

    return after ?? later[laterIndex] ?? state.pullRequests[key];
  };

  const port: GithubPort = {
    readPullRequest: (ref, heads) => {
      calls.push('readPullRequest');

      const key = `${ref.repo}#${ref.number}`;

      readCounts.set(key, (readCounts.get(key) ?? 0) + 1);

      const reading = findReading(ref);

      if (reading === undefined) {
        return Promise.resolve({
          kind: 'unreadable',
          reason: `GitHub holds no pull request ${ref.repo}#${ref.number}`,
        });
      }

      if (reading.state === 'open' && !heads.every((head) => head === reading.head)) {
        return Promise.resolve({
          kind: reading.kind,
          githubID: reading.githubID,
          title: reading.title,
          head: reading.head,
          state: 'moved',
        });
      }

      return Promise.resolve(reading);
    },
    merge: (request) => {
      const head = findReading(request.ref)?.head;

      calls.push('merge');

      if (head !== request.head) {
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
    listTryBranches: (tryID) => {
      calls.push('listTryBranches');

      return Promise.resolve(
        (state.tryBranches ?? []).filter(
          (branch) => branch.branch.startsWith(`try/${tryID}/`) && !isGone(branch),
        ),
      );
    },
    removeTryBranch: (branch) => {
      calls.push('removeTryBranch');
      removed.push(branch);

      return Promise.resolve();
    },
  };

  return { port, calls, merges, closed, removed };
}
