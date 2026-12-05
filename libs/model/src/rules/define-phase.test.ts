import { expect, expectTypeOf, test } from 'bun:test';
import { brandSchemas } from '../rows/brand-schemas.ts';
import { buildMockV1AttemptRow } from '../test-utils/build-mock-v1-attempt-row.ts';
import { buildMockV1ItemView } from '../test-utils/build-mock-v1-item-view.ts';
import { definePhase } from './define-phase.ts';
import type { PhaseKind, Settlement } from './types.ts';

test('it gives the registry a phase kind that settles the close-out it is given', () => {
  const phase: PhaseKind = definePhase({
    name: brandSchemas.phaseName.parse('check'),
    version: 1,
    worker: brandSchemas.workerKindName.parse('atc.session'),
    outcomes: ['passed', 'failed'],
    needsAcceptance: false,
    input: (ctx) => ({ title: ctx.item.title }),
    closeOut: {
      parse: (raw) => ({ kind: 'valid', closeOut: { passed: raw === true } }),
      jsonSchema: { type: 'boolean' },
    },
    settle: (input) => ({
      state: input.closeOut.passed ? 'succeeded' : 'failed',
      failure: input.closeOut.passed ? null : 'the check failed',
      outcome: input.closeOut.passed ? 'passed' : 'failed',
      effects: [],
      frictionDropped: 0,
    }),
  });

  const settlement = phase.settle({
    attempt: buildMockV1AttemptRow(),
    item: buildMockV1ItemView(),
    closeOut: { passed: false },
    repos: new Set(),
    now: brandSchemas.instant.parse(1000),
  });

  expect(settlement).toStrictEqual({
    state: 'failed',
    failure: 'the check failed',
    outcome: 'failed',
    effects: [],
    frictionDropped: 0,
  });
});

test('it refuses at compile time a settle that answers with an outcome the kind does not list', () => {
  type Listed = Parameters<
    typeof definePhase<unknown, Record<string, never>, readonly ['passed', 'failed']>
  >[0];

  expectTypeOf<() => Settlement<'passed'>>().toExtend<Listed['settle']>();
  expectTypeOf<() => Settlement<'approved'>>().not.toExtend<Listed['settle']>();
});
