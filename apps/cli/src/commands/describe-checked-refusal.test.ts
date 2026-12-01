import { expect, test } from 'bun:test';
import { describeCheckedRefusal } from './describe-checked-refusal.ts';

test.each([
  {
    refusal: { reason: 'no-forge' },
    line: 'this server cannot read GitHub, so it records no check or verdict: record a test or a live-check that you ran',
  },
  {
    refusal: { reason: 'no-pull-request' },
    line: 'this item has no pull request yet, so boxxy records no check or verdict: record a test or a live-check that you ran',
  },
  {
    refusal: { reason: 'pull-request-closed' },
    line: 'the pull request is closed or merged, so boxxy records no check or verdict for it: record a test or a live-check that you ran',
  },
  {
    refusal: { reason: 'check-pending', check: 'pr / checks', head: 'abc' },
    line: 'check "pr / checks" is still running at abc: do not wait for CI, because the merge step waits for every required check; record a test or a live-check that you ran, and close out',
  },
  {
    refusal: { reason: 'check-failed', check: 'pr / checks', head: 'abc' },
    line: 'check "pr / checks" did not pass at abc: fix the cause and push, then record a test or a live-check that shows the fix',
  },
  {
    refusal: { reason: 'check-missing', check: 'pr / checks', head: 'abc' },
    line: 'no check run named "pr / checks" at abc, and a build cites no CI check: record a test or a live-check that you ran',
  },
  {
    refusal: { reason: 'verify-pending', feature: 'file-item', head: 'abc' },
    line: 'the verify gate has not finished at abc: do not wait for CI; record the verdict that `bun verify done` gave on your machine as a live-check, and close out',
  },
  {
    refusal: { reason: 'verify-failed', feature: 'file-item', head: 'abc', note: 'no report' },
    line: 'the verify gate failed at abc (no report): fix the report, then record the verdict that `bun verify done` gave on your machine as a live-check',
  },
  {
    refusal: { reason: 'verdict-missing', feature: 'file-item', head: 'abc' },
    line: 'the verify report at abc lists no verified feature "file-item": run its journey and `bun verify done`, then record that verdict as a live-check',
  },
])('it describes the refusal $refusal.reason', (row) => {
  expect(describeCheckedRefusal(row.refusal)).toBe(row.line);
});
