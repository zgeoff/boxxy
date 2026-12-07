import { expect, test } from 'bun:test';
import { buildMockWringerReport } from './build-mock-wringer-report.ts';

test('it builds a complete report when every changed feature is verified', () => {
  const report = buildMockWringerReport({
    features: [
      { name: 'item-list', status: 'verified' },
      { name: 'runner', status: 'unchanged' },
    ],
  });

  expect([report.complete, report.features.map((feature) => feature.changed)]).toStrictEqual([
    true,
    [true, false],
  ]);
});

test('it builds an incomplete report when a changed feature has no fresh verdict', () => {
  const report = buildMockWringerReport({ features: [{ name: 'merge', status: 'stale' }] });

  expect(report.complete).toBeFalse();
});
