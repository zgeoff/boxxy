import { defineFlow, end } from '@boxxy/kit';
import { jsonlFile } from '@boxxy/reporter-jsonl';
import { z } from 'zod';

const toFile = { via: jsonlFile, settings: {} };

// Asks its owner to approve the memo, waits for the answer, and ends with it.
export const memoFlow = defineFlow({
  name: 'memo',
  input: z.object({ text: z.string().min(1) }),
  steps: {},
  recipes: {},
  receives: { approve: z.object({ approved: z.boolean() }) },
  reports: { approvalNeeded: z.object({ text: z.string() }) },
  reporters: { approvalNeeded: toFile },
  run: async (item, _steps, tools) => {
    tools.reports.approvalNeeded.send('approval/1', { text: item.fields.text });

    const answer = await tools.messages.next('approve');

    const reason = answer.value.approved ? 'approved' : 'declined';

    return end(reason, { by: answer.by });
  },
});
