import { expect, test } from 'bun:test';
import { buildMockStartRequest } from './build-mock-start-request.ts';

test('it builds a start request with the overrides given', () => {
  expect(buildMockStartRequest({ attemptId: 'at_9', try: { id: 'try_1' } })).toStrictEqual({
    attemptId: 'at_9',
    step: 'build',
    function: null,
    settings: {},
    pluginSettings: null,
    files: {},
    input: { spec: 'Fix the parser' },
    outcomes: {},
    context: { item: 'bx-1', title: 'Fix the parser', fields: {} },
    continues: null,
    try: { id: 'try_1' },
    rerun: null,
  });
});
