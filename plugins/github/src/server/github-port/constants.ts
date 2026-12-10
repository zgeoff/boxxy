export const githubAPIURL = 'https://api.github.com';
export const apiVersion = '2022-11-28';

export const githubLimits = {
  // GitHub's largest page size
  pageSize: 100,

  // 300 check runs and 300 commit statuses at one head; a head with more reads the first 300
  maxCheckPages: 3,

  // 300 rules on one branch, from every ruleset that targets it; a branch with more throws, because
  // a rule past the limit can be a required check
  maxRulePages: 3,

  // 2,000 open pull requests of one repo; a try's pull requests past them stay open
  maxPullRequestPages: 20,

  // GitHub refuses an App's JWT that lasts longer than 10 minutes or starts in the future, so the
  // JWT starts a minute early to allow for clock drift
  jwtStartEarlySeconds: 60,
  jwtLifetimeSeconds: 540,
} as const;
