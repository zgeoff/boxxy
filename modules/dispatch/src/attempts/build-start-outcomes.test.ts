import { expect, test } from 'bun:test';
import { buildStartOutcomes } from './build-start-outcomes.ts';

test("it wraps each outcome's schema in one required result, without its $schema mark", () => {
  expect(
    buildStartOutcomes({
      built: {
        $schema: 'https://json-schema.org/draft/2020-12/schema',
        type: 'object',
        properties: { head: { type: 'string' } },
      },
      blocked: { type: 'object', properties: {} },
    }),
  ).toStrictEqual({
    $schema: 'http://json-schema.org/draft-07/schema#',
    type: 'object',
    properties: {
      result: {
        anyOf: [
          {
            type: 'object',
            properties: {
              outcome: { type: 'string', const: 'built' },
              value: { type: 'object', properties: { head: { type: 'string' } } },
            },
            required: ['outcome', 'value'],
            additionalProperties: false,
          },
          {
            type: 'object',
            properties: {
              outcome: { type: 'string', const: 'blocked' },
              value: { type: 'object', properties: {} },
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
