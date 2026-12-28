import { expect, test } from 'bun:test';
import invariant from 'tiny-invariant';
import { buildMockStoredAttempt } from '../test-utils/build-mock-stored-attempt.ts';
import { buildMockStoredItem } from '../test-utils/build-mock-stored-item.ts';
import { buildMockVersion } from '../test-utils/build-mock-version.ts';
import { buildStartRequest } from './build-start-request.ts';

test("it builds the start from the claimed version's recipe, its files and the item", () => {
  const files = new Map([
    ['prompts/build.md', 'Build the fix.'],
    ['prompts/review.md', 'Review the fix.'],
  ]);

  expect(
    buildStartRequest({
      attempt: buildMockStoredAttempt({ attemptId: 'at_4', recipe: 'build-v1', step: 'build' }),
      item: buildMockStoredItem({
        key: 'bx-1',
        title: 'Fix the parser',
        fields: { repo: 'acme/web', urgent: true, labels: ['parser'] },
      }),
      version: buildMockVersion({ files }),
    }),
  ).toStrictEqual({
    attemptId: 'at_4',
    step: 'build',
    function: null,
    settings: { prompt: 'prompts/build.md' },
    files: { 'prompts/build.md': 'Build the fix.' },
    input: { spec: 'Fix the parser' },
    outcomes: expect.objectContaining({ required: ['result'] }),
    context: {
      item: 'bx-1',
      title: 'Fix the parser',
      fields: { repo: 'acme/web', urgent: 'true' },
    },
    continues: null,
    try: null,
    rerun: null,
  });
});

test("it wraps the step's draft-07 start outcomes, not its contract schemas", () => {
  const request = buildStartRequest({
    attempt: buildMockStoredAttempt({ step: 'build' }),
    item: buildMockStoredItem(),
    version: buildMockVersion({
      manifest: {
        contracts: {
          steps: {
            build: {
              input: { type: 'object' },
              outcomes: { built: { type: 'array', prefixItems: [{ type: 'string' }] } },
            },
          },
          receives: {},
        },
        startOutcomes: { build: { built: { type: 'array', items: [{ type: 'string' }] } } },
      },
    }),
  });

  expect(request.outcomes).toStrictEqual({
    $schema: 'http://json-schema.org/draft-07/schema#',
    type: 'object',
    properties: {
      result: {
        anyOf: [
          {
            type: 'object',
            properties: {
              outcome: { type: 'string', const: 'built' },
              value: { type: 'array', items: [{ type: 'string' }] },
            },
            required: ['outcome', 'value'],
            additionalProperties: false,
          },
        ],
      },
    },
    required: ['result'],
    additionalProperties: false,
  });
});

test.each([
  {
    name: "the run's returned attempt on a worker that can continue",
    canContinue: true,
    resumable: { attemptId: 'at_2', session: 'ses_2' },
    continues: { attemptId: 'at_2', session: 'ses_2' },
  },
  {
    name: 'the attempt the flow names when the run has none to resume',
    canContinue: true,
    resumable: null,
    continues: { attemptId: 'at_1', session: 'ses_1' },
  },
  {
    name: 'the attempt the flow names on a worker that continues no session',
    canContinue: false,
    resumable: { attemptId: 'at_2', session: 'ses_2' },
    continues: { attemptId: 'at_1', session: 'ses_1' },
  },
])('it continues $name', (row) => {
  const [recipe] = buildMockVersion().manifest.recipes;

  invariant(recipe, 'the mock version has a recipe');

  const request = buildStartRequest({
    attempt: buildMockStoredAttempt({
      attemptId: 'at_3',
      continues: { attemptId: 'at_1', session: 'ses_1' },
      resumable: row.resumable,
    }),
    item: buildMockStoredItem(),
    version: buildMockVersion({
      manifest: { recipes: [{ ...recipe, canContinue: row.canContinue }] },
    }),
  });

  expect(request.continues).toStrictEqual(row.continues);
});

test('it passes the try an item on a draft runs for', () => {
  const request = buildStartRequest({
    attempt: buildMockStoredAttempt(),
    item: buildMockStoredItem({ try: 't_91c2' }),
    version: buildMockVersion(),
  });

  expect(request.try).toStrictEqual({ id: 't_91c2' });
});

test.each([
  { key: 'build/2', rerun: { startCommit: '9f3a1c7' } },
  { key: 'review/1', rerun: null },
])(
  "it passes a copy's recorded bag to an attempt under $key only when the copy cuts at that key",
  (row) => {
    const request = buildStartRequest({
      attempt: buildMockStoredAttempt({ key: row.key }),
      item: buildMockStoredItem({
        try: 't_91c2',
        copy: { from: 'bx-1', at: 'build/2', through: 3, rerun: { startCommit: '9f3a1c7' } },
      }),
      version: buildMockVersion(),
    });

    expect(request.rerun).toStrictEqual(row.rerun);
  },
);
