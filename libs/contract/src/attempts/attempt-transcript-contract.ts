import { brandSchemas, sessionRecordSchema, transcriptRowSchema } from '@boxxy/model';
import { z } from 'zod';
import { makeReadTool } from '../tools/make-read-tool.ts';

const id = z.string().min(1).max(64);
const notFound = { NOT_FOUND: { message: 'no such attempt', data: z.object({ attempt: id }) } };

const transcriptInput = z.object({
  attempt: id.describe('The ID of the attempt, as item_get lists it.'),
  cursor: z
    .string()
    .regex(/^\d{1,9}$/u)
    .optional()
    .describe(
      "The `next` value of the previous page, such as '200'. Leave it out to read from the first row.",
    ),
  limit: z
    .number()
    .int()
    .min(1)
    .max(500)
    .optional()
    .describe('The most rows to return, from 1 to 500. Leave it out for 100.'),
});

const headerSchema = z.object({
  atcSession: brandSchemas.atcSessionId,
  record: sessionRecordSchema.nullable(),
  exitDetail: z.string().nullable(),
});

const savedTranscript = z.object({
  state: z.literal('saved'),
  header: headerSchema.describe(
    "The session's atc ID, atc's record of its workspace, branches and pull requests, and atc's last word on why it ended.",
  ),
  rows: z
    .array(transcriptRowSchema)
    .describe('The messages this attempt wrote on this page, oldest first.'),
  next: z.string().nullable().describe('The cursor of the next page; null on the last page.'),
});

const transcriptOutput = z.discriminatedUnion('state', [
  savedTranscript,
  z.object({
    state: z.literal('missing'),
    error: z.string().nullable().describe('Why boxxy could not save the transcript.'),
  }),
  z.object({ state: z.literal('not-saved') }),
]);

// The owner's read of the transcript that cleanup saved when it forgot the attempt's session.
export const attemptTranscriptContract = {
  transcript: makeReadTool(
    'attempt_transcript',
    "Returns the saved transcript of one attempt's session: a header with atc's record of the session and why it ended, then its messages a page at a time, oldest first. Use it to find out why an attempt took long, stalled or failed, after boxxy has forgotten its session. To see an attempt's state, launch prompt and close-out, use attempt_get. The attempts of a kept session share one transcript, and it returns only the messages from this attempt's start up to its end. It returns at most 500 rows a call, and no rows when the state is `missing` or `not-saved` (the session is not forgotten yet).",
  )
    .errors(notFound)
    .input(transcriptInput)
    .output(transcriptOutput),
};
