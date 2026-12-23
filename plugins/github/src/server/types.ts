export interface PullRequestRef {
  // `owner/name`
  readonly repo: string;
  readonly number: number;
}

// `other` is a check that ended with no pass and no failure, such as one cancelled.
export type CheckState = 'success' | 'failure' | 'pending' | 'other';

// GitHub works out whether the head merges into the base after each push, and reads `unknown`
// until it has.
export type Mergeable = 'clean' | 'conflict' | 'unknown';

export type PullRequestReading = {
  readonly kind: 'read';

  // GitHub's own id of the pull request, which the record joins on
  readonly githubID: number;
  readonly title: string;
  readonly head: string;
} & (
  | {
      readonly state: 'open';
      readonly mergeable: Mergeable;

      // the worst state among the runs that count for each check at the head, by name
      readonly checks: Readonly<Record<string, CheckState>>;

      // the checks the base branch requires
      readonly baseRequired: readonly string[];
    }

  // open at a head that is not every head the read asked for, so the port read no checks
  | { readonly state: 'moved' }
  | { readonly state: 'merged'; readonly mergeCommit: string }
  | { readonly state: 'closed' }
);

// GitHub holds no such pull request, or the App can't read its repo or the repo's workflow runs.
export interface Unreadable {
  readonly kind: 'unreadable';
  readonly reason: string;
}

export interface MergeRequest {
  readonly ref: PullRequestRef;

  // GitHub merges only while the pull request's head is this commit
  readonly head: string;
  readonly method: MergeMethod;

  // the merge commit's subject, which a squash takes as its commit's subject
  readonly title: string;
}

type MergeMethod = 'merge' | 'squash' | 'rebase';

export type MergeAnswer =
  | { readonly kind: 'merged'; readonly commit: string }
  | { readonly kind: 'head-moved' }
  | { readonly kind: 'not-mergeable'; readonly reason: string };

// An open pull request of a try, labelled `try`, from a branch of its own repo under
// `try/<try id>/`.
export interface TryWork {
  readonly ref: PullRequestRef;
  readonly branch: string;
}

// A branch of a repo the port lists, under `try/<try id>/`, with or without a pull request.
export interface TryBranch {
  readonly repo: string;
  readonly branch: string;
}

export interface GithubPort {
  // Reads the checks only when the head is every head in `heads`. `checks` names the checks the merge
  // requires beside the base branch's.
  readonly readPullRequest: (
    ref: PullRequestRef,
    heads: readonly string[],
    checks: readonly string[],
  ) => Promise<PullRequestReading | Unreadable>;
  readonly merge: (request: MergeRequest) => Promise<MergeAnswer>;
  readonly listTryWork: (tryID: string) => Promise<readonly TryWork[]>;

  // deletes the pull request's branch, then closes it
  readonly closeTryWork: (work: TryWork) => Promise<void>;
  readonly listTryBranches: (tryID: string) => Promise<readonly TryBranch[]>;

  // a branch already gone counts as deleted
  readonly removeTryBranch: (branch: TryBranch) => Promise<void>;
}
