import { expect, test } from 'bun:test';
import type { BuildCloseOut, FactId } from '@boxxy/model';
import { brandSchemas } from '@boxxy/model';
import { buildMockEvidenceRow } from '@boxxy/model/test-utils/build-mock-evidence-row';
import { buildMockSettledAttemptRow } from '@boxxy/model/test-utils/build-mock-settled-attempt-row';
import { collectCitedChecks } from './collect-cited-checks.ts';

function setupTest() {
  return {
    // a `built` close-out that cites each fact for its own criterion
    builtCloseOut: (cited: readonly FactId[]): BuildCloseOut => ({
      result: { kind: 'built' },
      criteria: cited.map((factId, index) => ({
        criterion: brandSchemas.criterionId.parse(`a${index + 1}`),
        evidence: factId,
      })),
      openItems: [],
      friction: [],
      frictionDropped: 0,
    }),
  };
}

test('it collects each check that the latest built close-out cites, once', () => {
  const ctx = setupTest();
  const vmBoot = buildMockEvidenceRow({ kind: 'check', ref: 'ci / vm-boot' });
  const vmBootAgain = buildMockEvidenceRow({ kind: 'check', ref: 'ci / vm-boot' });
  const unitTest = buildMockEvidenceRow({ kind: 'test', ref: 'boot.test.ts' });
  const uncited = buildMockEvidenceRow({ kind: 'check', ref: 'ci / lint' });

  const build = buildMockSettledAttemptRow({
    phase: 'build',
    outcome: 'built',
    endedAt: 2000,
    closeOut: ctx.builtCloseOut([vmBoot.factId, vmBootAgain.factId, unitTest.factId]),
  });

  expect(collectCitedChecks([build], [vmBoot, vmBootAgain, unitTest, uncited])).toStrictEqual([
    'ci / vm-boot',
  ]);
});

test('it reads only the latest built close-out', () => {
  const ctx = setupTest();
  const older = buildMockEvidenceRow({ kind: 'check', ref: 'ci / vm-boot' });
  const newer = buildMockEvidenceRow({ kind: 'check', ref: 'ci / arm-boot' });

  const attempts = [
    buildMockSettledAttemptRow({
      phase: 'build',
      outcome: 'built',
      endedAt: 1000,
      closeOut: ctx.builtCloseOut([older.factId]),
    }),
    buildMockSettledAttemptRow({
      phase: 'build',
      outcome: 'built',
      endedAt: 2000,
      closeOut: ctx.builtCloseOut([newer.factId]),
    }),
    buildMockSettledAttemptRow({ phase: 'review', outcome: 'passed', endedAt: 3000 }),
  ];

  expect(collectCitedChecks(attempts, [older, newer])).toStrictEqual(['ci / arm-boot']);
});

test('it collects nothing when the item has no built close-out', () => {
  const blocked = buildMockSettledAttemptRow({
    phase: 'build',
    outcome: 'blocked',
    endedAt: 1000,
    failure: 'blocked',
  });

  expect(collectCitedChecks([blocked], [])).toStrictEqual([]);
});
