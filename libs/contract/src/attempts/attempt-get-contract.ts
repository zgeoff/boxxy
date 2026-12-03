import { attemptRowSchema } from '@boxxy/model';
import { z } from 'zod';
import { makeReadTool } from '../tools/make-read-tool.ts';
import { transcriptSummarySchema } from './transcript-summary-schema.ts';

const id = z.string().min(1).max(64);
const notFound = { NOT_FOUND: { message: 'no such attempt', data: z.object({ attempt: id }) } };
const attemptNote = z.object({ seq: z.number().int(), at: z.number(), text: z.string() });

const attemptExtras = z.object({
  transcript: transcriptSummarySchema,
  notes: z
    .array(attemptNote)
    .describe("The session's own progress notes on the attempt, oldest first."),
});

// The owner's read of one attempt in full, with the launch prompt and the input that every other
// answer leaves out.
export const attemptGetContract = {
  get: makeReadTool(
    'attempt_get',
    "Returns one attempt in full, with its launch prompt, input, close-out, the state of its saved transcript and the session's progress notes.",
  )
    .errors(notFound)
    .input(z.object({ attempt: id.describe('The ID of the attempt, as item_get lists it.') }))
    .output(z.intersection(attemptRowSchema, attemptExtras)),
};
