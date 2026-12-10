import { expect, test } from 'bun:test';
import { buildMockStartRequest } from './build-mock-start-request.ts';

test('it builds an agent-session start request with the overrides given', () => {
  expect(buildMockStartRequest({ attemptId: 'at_9', try: { id: 'try_1' } })).toStrictEqual({
    attemptId: 'at_9',
    step: 'build',
    function: null,
    settings: {
      agent: 'builder',
      model: 'claude-sonnet-4-5',
      effort: 'high',
      prompt: 'prompts/build.md',
      tools: ['Read', 'Edit'],
      skills: [],
    },
    pluginSettings: null,
    files: { 'prompts/build.md': 'Build {{ title }} from {{ input }}.' },
    input: { spec: 'Fix the parser' },
    outcomes: {
      type: 'object',
      properties: { result: { type: 'object' } },
      required: ['result'],
    },
    context: { item: 'bx-1', title: 'Fix the parser', fields: { repo: 'acme/widgets' } },
    continues: null,
    try: { id: 'try_1' },
    rerun: null,
  });
});
