import { buildNoteDeployment } from '@boxxy/versions/test-utils/build-note-deployment';
import { defineBench } from '@zgeoff/rig/bench';
import { systemClock } from '@zgeoff/std';
import invariant from 'tiny-invariant';
import { createSubprocessHost } from '../src/create-subprocess-host.ts';
import { buildRefreshRequest } from '../src/test-utils/build-refresh-request.ts';
import { refreshFlow } from '../src/test-utils/constants.ts';

// The versions design's budget: a refresh of 20,000 items of 20 history entries through one warm
// evaluator under 60 seconds. rig makes 25 runs, 5 to warm up and 20 it measures, so each run
// evaluates 800 items, and the 25 together cover 20,000, with the budget shared out the same way.
const itemsPerRun = 800;

export default defineBench({
  name: 'refresh 800 items of 20 entries through one evaluator process',
  budget: `${(60_000 * itemsPerRun) / 20_000}ms`,
  setup: async () => {
    const host = createSubprocessHost({ clock: systemClock });

    const evaluator = host.start({
      bundle: new TextEncoder().encode(buildNoteDeployment({ run: refreshFlow })),
      installed: { workers: ['writer'], functions: [], processes: [], reporters: [] },
    });

    const checked = await evaluator.request({ kind: 'check', live: null });

    invariant(checked.kind === 'checked', `the evaluator answered the check with ${checked.kind}`);

    return {
      evaluator,
      [Symbol.asyncDispose]: () => {
        evaluator.stop();

        return Promise.resolve();
      },
    };
  },
  run: async (context) => {
    for (let index = 0; index < itemsPerRun; index += 1) {
      const reply = await context.evaluator.request(buildRefreshRequest(index));

      invariant(reply.kind === 'evaluated', `an evaluation answered ${reply.kind}`);
    }
  },
});
