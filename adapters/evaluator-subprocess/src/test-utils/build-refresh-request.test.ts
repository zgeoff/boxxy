import { expect, onTestFinished, test } from 'bun:test';
import { buildNoteDeployment } from '@boxxy/versions/test-utils/build-note-deployment';
import { systemClock } from '@zgeoff/std';
import { createSubprocessHost } from '../create-subprocess-host.ts';
import { buildRefreshRequest } from './build-refresh-request.ts';
import { refreshFlow } from './constants.ts';

function setupTest() {
  const host = createSubprocessHost({ clock: systemClock });

  const evaluator = host.start({
    bundle: new TextEncoder().encode(buildNoteDeployment({ run: refreshFlow })),
    installed: { workers: ['writer'], functions: [], processes: [], reporters: [], events: [] },
  });

  onTestFinished(() => {
    evaluator.stop();
  });

  return { evaluator };
}

test('it builds a request on which the refresh flow reads twenty drafts and ends', async () => {
  const ctx = setupTest();

  const reply = await ctx.evaluator.request(buildRefreshRequest(7));

  expect(reply).toStrictEqual({
    kind: 'evaluated',
    evaluation: {
      intents: [],
      verdict: { kind: 'end', reason: 'drafted' },
      reads: Array.from({ length: 20 }, (_, entry) => `draft/${entry + 1}`),
      awaits: [],
      faults: [],
      itemFields: null,
    },
  });
});
