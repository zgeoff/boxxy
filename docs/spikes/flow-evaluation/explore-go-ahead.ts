// Prints every path of the go-ahead flow that the explorer finds.
// bun explore-go-ahead.ts [--stale-answers]
import { drainSync } from './engine/drains.ts';
import { explore, type ExploreInput } from './engine/explore.ts';
import { goAheadFlow } from './flows/go-ahead.ts';

export const goAheadExploration: Omit<ExploreInput, 'messages' | 'budget'> = {
  flow: goAheadFlow,
  item: { key: 'item-1', fields: { spec: 'fix the login loop', repo: 'acme/web' } },
  attempts: 2,
  drain: drainSync,
  outcomes: {
    build: [
      {
        outcome: 'built',
        value: {
          pullRequest: { repo: 'acme/web', number: 412 },
          head: 'h1',
          url: 'https://example.test/pr/412',
        },
      },
      { outcome: 'blocked', value: null },
    ],
    diff: [
      { outcome: 'listed', value: { paths: ['flows/land.ts'] } },
      { outcome: 'listed', value: { paths: ['src/login.ts'] } },
    ],
    merge: [
      { outcome: 'merged', value: { commit: 'c9' } },
      { outcome: 'conflicted', value: null },
    ],
  },
};

export const answersForThisHead = [
  { head: 'h1', choice: 'merge' },
  { head: 'h1', choice: 'stop' },
];

if (import.meta.main) {
  const stale = Bun.argv.includes('--stale-answers');
  const messages = {
    goAhead: stale ? [...answersForThisHead, { head: 'h0', choice: 'merge' }] : answersForThisHead,
  };
  const started = performance.now();
  const exploration = await explore({ ...goAheadExploration, messages, budget: 10_000 });
  const elapsedMs = performance.now() - started;

  for (const path of stale ? exploration.paths.slice(0, 5) : exploration.paths) {
    const verdict =
      path.verdict.kind === 'waiting' ? 'waiting' : `${path.verdict.kind}: ${path.verdict.reason}`;
    console.log(`${path.runs.join(' → ')}\n    ⇒ ${verdict}`);
  }
  console.log(
    `\n${exploration.paths.length} paths, ${exploration.faults.length} faults, ${exploration.evaluations} evaluations, ` +
      `stoppedAtBudget: ${exploration.stoppedAtBudget}, ${elapsedMs.toFixed(0)} ms`,
  );
}
