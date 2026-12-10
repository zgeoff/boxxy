import type { StartRequest } from '@boxxy/model';

// A start of a `proc` recipe that runs the process `lint`, for an item with no repo.
export function buildMockStartRequest(overrides: Partial<StartRequest> = {}): StartRequest {
  return {
    attemptId: 'at_1',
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
    try: null,
    rerun: null,
    ...overrides,
  };
}
