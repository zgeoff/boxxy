import { expect, test } from 'bun:test';
import type { Edge } from '@boxxy/model';
import { brandSchemas } from '@boxxy/model';
import { buildMockPipeline } from '@boxxy/model/test-utils/build-mock-pipeline';
import { buildMockSettledAttemptRow } from '@boxxy/model/test-utils/build-mock-settled-attempt-row';
import { buildMockV1AttemptRow } from '@boxxy/model/test-utils/build-mock-v1-attempt-row';
import { collectAcceptedSteps } from './collect-accepted-steps.ts';

test.each<{
  title: string;
  ownAccepted: Edge;
  phases: string[];
  targetAccepted?: Edge;
  history: { phase: string; outcome: string; endedAt: number }[];
  expected: string | null;
}>([
  {
    title: 'a kind whose pipeline starts at design',
    ownAccepted: 'next',
    phases: ['design', 'build'],
    history: [],
    expected: 'design',
  },
  {
    title: 'a kind whose pipeline starts at build',
    ownAccepted: 'next',
    phases: ['build', 'review'],
    history: [],
    expected: 'build',
  },
  {
    title: 'a kind whose triage step goes next to design',
    ownAccepted: 'next',
    phases: ['triage', 'design', 'build'],
    history: [],
    expected: 'design',
  },
  {
    title: 'a kind whose triage step goes on to build',
    ownAccepted: 'next',
    phases: ['triage', 'design', 'build'],
    targetAccepted: { to: brandSchemas.phaseName.parse('build') },
    history: [],
    expected: 'build',
  },
  {
    title: 'an item whose own kind holds on accepted',
    ownAccepted: { hold: brandSchemas.rulesHoldReason.parse('owner decides') },
    phases: ['design', 'build'],
    history: [],
    expected: null,
  },
  {
    title: 'an item that a design already passed',
    ownAccepted: 'next',
    phases: ['design', 'build'],
    history: [{ phase: 'design', outcome: 'designed', endedAt: 1000 }],
    expected: 'build',
  },
  {
    title: 'a triage edge to design whose max is used up',
    ownAccepted: 'next',
    phases: ['triage', 'design', 'build'],
    targetAccepted: { to: brandSchemas.phaseName.parse('design'), max: 1 },
    history: [{ phase: 'triage', outcome: 'accepted', endedAt: 1000 }],
    expected: null,
  },
])('#collectAcceptedSteps finds the step after an accepted triage for $title', (row) => {
  const own = brandSchemas.itemKindName.parse('idea');
  const target = brandSchemas.itemKindName.parse('feature');
  const attempt = buildMockV1AttemptRow({ phase: brandSchemas.phaseName.parse('triage') });

  const steps = collectAcceptedSteps({
    kinds: new Map([
      [
        own,
        {
          pipeline: buildMockPipeline({
            phases: ['triage'],
            steps: { triage: { on: { accepted: row.ownAccepted } } },
          }),
        },
      ],
      [
        target,
        {
          pipeline: buildMockPipeline({
            phases: row.phases,
            steps: { triage: { on: { accepted: row.targetAccepted ?? 'next' } } },
          }),
        },
      ],
    ]),
    kind: own,
    attempt,
    attempts: [...row.history.map((settled) => buildMockSettledAttemptRow(settled)), attempt],
    levers: [],
    now: brandSchemas.instant.parse(5000),
  });

  const phase: string | null = steps.get(target)?.phase ?? null;

  expect(phase).toBe(row.expected);
});
