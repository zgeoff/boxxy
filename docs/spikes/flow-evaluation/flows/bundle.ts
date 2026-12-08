// The stand-in for a version's bundle: every flow the evaluator can run, by name.
import type { Flow } from '../engine/types.ts';
import * as cases from './cases.ts';
import { goAheadFlow } from './go-ahead.ts';
import { rolloutFlow } from './rollout.ts';
import { sequenceFlow } from './sequence.ts';

export const flows: Readonly<Record<string, Flow>> = Object.fromEntries(
  [goAheadFlow, rolloutFlow, sequenceFlow, ...Object.values(cases)].map((flow) => [
    flow.name,
    flow,
  ]),
);
