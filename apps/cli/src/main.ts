#!/usr/bin/env bun
import { readFile } from 'node:fs/promises';
import { createGitRunner } from '@boxxy/git-subprocess';
import { runCLI } from './cli/run-cli.ts';

// The entry of the `boxxy` command: the real environment, stdin, files and git, given to `runCLI`.
const result = await runCLI(
  {
    env: process.env,
    readStdin: () => Bun.stdin.text(),
    readFile: (path) => readFile(path, 'utf8'),
    runGit: createGitRunner(process.env),
    sleep: (durationMs) => Bun.sleep(durationMs),
    now: () => Date.now(),
    writeStdout: (text) =>
      new Promise((resolve, reject) => {
        process.stdout.write(text, (error) => {
          if (error) {
            reject(error);
          } else {
            resolve();
          }
        });
      }),
  },
  process.argv.slice(2),
);

process.stdout.write(result.stdout);
process.stderr.write(result.stderr);
process.exit(result.exitCode);
