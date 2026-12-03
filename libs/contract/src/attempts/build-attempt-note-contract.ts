import { z } from 'zod';
import { makeWriteTool } from '../tools/make-write-tool.ts';

// The wire takes a longer text than the server stores, so a note that is too long gets the
// typed `too-long` refusal in place of a validation error.
const wireMaxChars = 20_000;

const noteOutput = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('noted'), seq: z.number().int() }),
  z.object({
    kind: z.literal('refused'),
    reason: z.enum(['no-attempt', 'not-current', 'empty', 'too-long', 'too-many']),
  }),
]);

// A session's progress note on its attempt. `session` is the session reference every call from
// inside a session carries. It writes a store row and no fact.
export function buildAttemptNoteContract<Session extends z.ZodType>(session: Session) {
  return {
    note: makeWriteTool(
      'attempt_note',
      'Stores a short progress note on the attempt of this session: what you did and what is next. If this attempt fails, the next attempt of the phase reads its notes. A note holds at most 2,000 characters, and an attempt at most 50 notes. Returns the number of the note.',
    )
      .input(
        z.object({
          session,
          text: z
            .string()
            .max(wireMaxChars)
            .describe('What you did and what is next, in 2,000 characters or fewer.'),
        }),
      )
      .output(noteOutput),
  };
}
