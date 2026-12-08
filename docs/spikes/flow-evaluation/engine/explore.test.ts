import { expect, test } from 'bun:test';
import { answersForThisHead, goAheadExploration } from '../explore-go-ahead.ts';
import { explore } from './explore.ts';

test('#explore finds every path of the go-ahead flow when each answer names this head', async () => {
  const exploration = await explore({
    ...goAheadExploration,
    messages: { goAhead: answersForThisHead },
    budget: 10_000,
  });

  expect({
    paths: exploration.paths.length,
    verdicts: [...new Set(exploration.paths.map((path) => JSON.stringify(path.verdict)))].sort(),
    faults: exploration.faults,
    stoppedAtBudget: exploration.stoppedAtBudget,
  }).toStrictEqual({
    paths: 49,
    verdicts: [
      '{"kind":"end","reason":"merged"}',
      '{"kind":"end","reason":"stopped"}',
      '{"kind":"hold","reason":"attempts used up"}',
      '{"kind":"hold","reason":"blocked"}',
      '{"kind":"hold","reason":"conflicted"}',
    ],
    faults: [],
    stoppedAtBudget: false,
  });
});

test('#explore never finishes the go-ahead flow when an answer can name an older head', async () => {
  const stale = { head: 'h0', choice: 'merge' };

  const exploration = await explore({
    ...goAheadExploration,
    messages: { goAhead: [...answersForThisHead, stale] },
    budget: 2_000,
  });

  expect(exploration.stoppedAtBudget).toBeTrue();
});
