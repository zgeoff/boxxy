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
    line: 'the pull request is closed, merged or gone, so boxxy records no check or verdict for it: record a test or a live-check that you ran',
  },
  {
    refusal: { reason: 'check-failed', check: 'pr / checks', head: 'abc' },
    line: 'check "pr / checks" did not pass at abc: fix the cause and push, then record a test or a live-check that shows the fix',
  },
  {
    refusal: { reason: 'verify-pending', feature: 'file-item', head: 'abc' },
    line: `boxxy read no finished verify gate at abc: do not wait for CI; record as a live-check the verdict you gave on your machine by the repo's verify skill, and close out`,
  },
  {
    refusal: { reason: 'verify-failed', feature: 'file-item', head: 'abc', note: 'no report' },
    line: `the verify gate did not pass at abc (no report): record as a live-check the verdict you gave on your machine by the repo's verify skill`,
  },
  {
    refusal: { reason: 'verdict-missing', feature: 'file-item', head: 'abc' },
    line: `the verify report at abc lists no verified feature "file-item": check that feature and record its verdict as the repo's verify skill says, then record that verdict as a live-check`,
  },
])('it describes the refusal $refusal.reason', (row) => {
  expect(describeCheckedRefusal(row.refusal)).toBe(row.line);
});
