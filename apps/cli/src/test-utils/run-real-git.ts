import { createGitRunner } from '@boxxy/git-subprocess';

// The real git subprocess, in the test process's environment, for a test that builds a repository.
export const runRealGit = createGitRunner(process.env);
