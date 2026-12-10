import type { StartRequest } from '@boxxy/model';

// A start of an `agent-session` recipe on the agent `builder`, in the repo `acme/widgets`.
export function buildMockStartRequest(overrides: Partial<StartRequest> = {}): StartRequest {
  return {
    attemptId: 'at_1',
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
    try: null,
    rerun: null,
    ...overrides,
  };
}
