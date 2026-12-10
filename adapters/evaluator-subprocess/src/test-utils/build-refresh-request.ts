import type { EvaluatorRequest } from '@boxxy/engine';

// An evaluation of the note `note-<index>` whose history holds the twenty settled drafts the refresh
// flow starts, so the flow reads every entry and ends.
export function buildRefreshRequest(index: number): EvaluatorRequest {
  const history = Array.from({ length: 20 }, (_, entry) => ({
    kind: 'attempt' as const,
    sequence: entry + 1,
    key: `draft/${entry + 1}`,
    step: 'draft',
    recipe: 'draft-v1',
    version: 'b3c1',
    attemptId: `attempt-${index}-${entry + 1}`,
    attempt: 1,
    input: { brief: 'Hi' },
    settled: { kind: 'done' as const, outcome: 'drafted' },
    value: { text: 'Hello.' },
  }));

  return {
    kind: 'evaluate',
    request: {
      version: 'b3c1',
      flow: 'write',
      item: {
        key: `note-${index}`,
        type: 'note',
        title: 'A note',
        body: '',
        fields: { brief: 'Hi' },
      },
      history,
      going: [],
      returned: {},
    },
  };
}
