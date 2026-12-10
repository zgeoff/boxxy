import type { StartRequest } from '@boxxy/model';

export function buildMockStartRequest(overrides: Partial<StartRequest> = {}): StartRequest {
  return {
    attemptId: 'at_1',
    step: 'build',
    function: null,
    settings: {},
    pluginSettings: null,
    files: {},
    input: { spec: 'Fix the parser' },
    outcomes: {},
    context: { item: 'bx-1', title: 'Fix the parser', fields: {} },
    continues: null,
    try: null,
    rerun: null,
    ...overrides,
  };
}
