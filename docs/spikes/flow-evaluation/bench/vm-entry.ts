// Built into one script that a `node:vm` context runs: the engine and the flows, with one global
// that answers an evaluation as JSON. The host passes its own drain in.
import { evaluate } from '../engine/evaluate.ts';
import type { Drain } from '../engine/types.ts';
import { flows } from '../flows/bundle.ts';

Object.assign(globalThis, {
  evaluateJSON: async (request: string, drain: Drain): Promise<string> => {
    const { flow, ...rest } = JSON.parse(request);
    return JSON.stringify(
      await evaluate({ ...rest, flow: flows[flow], attempts: 2, drain, awaitCheck: 'any-pending' }),
    );
  },
});
