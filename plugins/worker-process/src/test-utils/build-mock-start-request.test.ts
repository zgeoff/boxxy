import { expect, test } from 'bun:test';
import { buildMockStartRequest } from './build-mock-start-request.ts';

test('it builds a proc start request with the overrides given', () => {
  expect(buildMockStartRequest({ attemptId: 'at_9', try: { id: 'try_1' } })).toStrictEqual({
    attemptId: 'at_9',
    step: 'check',
    function: 'lint',
    settings: {},
    pluginSettings: null,
    files: {},
    input: { path: 'src' },
    outcomes: {
      type: 'object',
      properties: { result: { type: 'object' } },
      required: ['result'],
    },
    context: { item: 'bx-1', title: 'Lint the parser', fields: {} },
    continues: null,
    try: { id: 'try_1' },
    rerun: null,
  });
});
