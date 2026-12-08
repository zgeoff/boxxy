import { end } from '../engine/evaluate.ts';
import type { Flow } from '../engine/types.ts';

// Runs `work` under `work/1` … `work/<count>` one after another: the cost benchmark's flow, whose
// history grows by one entry per step.
export const sequenceFlow: Flow = {
  name: 'sequence',
  steps: ['work'],
  async run(item, { work }) {
    const count = item.fields['count'] as number;
    let total = 0;
    for (let index = 1; index <= count; index += 1) {
      const done = await work!.start(`work/${index}`, { index });
      total += done.value as number;
    }
    return end('done', total);
  },
};
