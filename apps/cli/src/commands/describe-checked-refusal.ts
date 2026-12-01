import { match } from 'ts-pattern';

// the refusals of a `check` or a `verdict`; the answer's other refusals are the command's own
interface CheckedRefusal {
  readonly reason: string;
  readonly check?: string;
  readonly feature?: string;
  readonly head?: string;
  readonly note?: string | undefined;
}

const recordInstead = 'record a test or a live-check that you ran';

const recordVerdict =
  'record the verdict that `bun verify done` gave on your machine as a live-check';

// One line for the agent to act on. The rules repository's pipeline contract tells a builder never
// to wait for CI, so each line points at a `test` or a `live-check`.
export function describeCheckedRefusal(refusal: CheckedRefusal): string {
  const check = refusal.check ?? '';
  const feature = refusal.feature ?? '';
  const head = refusal.head ?? '';
  const note = refusal.note === undefined ? '' : ` (${refusal.note})`;

  return match(refusal.reason)
    .with(
      'no-forge',
      () => `this server cannot read GitHub, so it records no check or verdict: ${recordInstead}`,
    )
    .with(
      'no-pull-request',
      () =>
        `this item has no pull request yet, so boxxy records no check or verdict: ${recordInstead}`,
    )
    .with(
      'pull-request-closed',
      () =>
        `the pull request is closed, merged or gone, so boxxy records no check or verdict for it: ${recordInstead}`,
    )
    .with(
      'check-pending',
      () =>
        `check "${check}" is still running at ${head}: do not wait for CI; ${recordInstead}, and close out`,
    )
    .with(
      'check-failed',
      () =>
        `check "${check}" did not pass at ${head}: fix the cause and push, then record a test or a live-check that shows the fix`,
    )
    .with(
      'check-missing',
      () =>
        `no check run named "${check}" at ${head}, and a build cites no CI check: ${recordInstead}`,
    )
    .with(
      'verify-pending',
      () =>
        `the verify gate has not finished at ${head}: do not wait for CI; ${recordVerdict}, and close out`,
    )
    .with('verify-failed', () => `the verify gate did not pass at ${head}${note}: ${recordVerdict}`)
    .with(
      'verdict-missing',
      () =>
        `the verify report at ${head} lists no verified feature "${feature}": run its journey and \`bun verify done\`, then record that verdict as a live-check`,
    )
    .otherwise(() => `boxxy refused: ${refusal.reason}`);
}
