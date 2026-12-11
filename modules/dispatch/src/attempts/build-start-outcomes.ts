import type { JsonSchema } from '@boxxy/kit';

// A JSON Schema draft-07 object whose one required property, `result`, is the union of the step's
// outcomes, each `{ outcome, value }`, so an agent host that refuses a top-level union takes it.
// Each outcome's draft-07 schema comes from the version's manifest without its `$schema` mark.
export function buildStartOutcomes(outcomes: Readonly<Record<string, JsonSchema>>): JsonSchema {
  return {
    $schema: 'http://json-schema.org/draft-07/schema#',
    type: 'object',
    properties: {
      result: {
        anyOf: Object.entries(outcomes).map(([outcome, schema]) => ({
          type: 'object',
          properties: {
            outcome: { type: 'string', const: outcome },
            value: buildUnmarkedSchema(schema),
          },
          required: ['outcome', 'value'],
          additionalProperties: false,
        })),
      },
    },
    required: ['result'],
    additionalProperties: false,
  };
}

function buildUnmarkedSchema(schema: JsonSchema): JsonSchema {
  return Object.fromEntries(Object.entries(schema).filter(([key]) => key !== '$schema'));
}
