import { transcriptRowSchema } from '@boxxy/model';
import { z } from 'zod';

// atc ids and names are short; the cap keeps a hostile answer from putting a large text in a row.
const text = z.string().min(1).max(512);
const time = z.number().int().nonnegative();

const lifecycleSchema = z.object({
  desired: z.enum(['run', 'sleep', 'stop']),
  harness: z.enum(['running', 'suspended', 'exited']),
});

// The fields of atc's session entry that boxxy reads; atc sends more, and the parse drops them.
// The enums are closed: a value atc adds later fails the parse, so boxxy never guesses its meaning.
// A field that only a reading needs is optional here and checked when present.
const sessionSchema = z.object({
  id: text,
  name: z.string().max(512),
  createdAt: time,
  state: z.enum(['idle', 'working', 'blocked', 'done', 'error', 'exited']),
  agentSessionID: text.optional(),
  lastAttachedAt: time.optional(),
  lifecycle: lifecycleSchema.optional(),
  host: z
    .object({ name: z.string().max(512), id: text.optional(), issuer: text.optional() })
    .optional(),
});

// `atc_session_get` declares the fields a reading needs, so a read without them fails the parse
const readSessionSchema = sessionSchema.extend({
  lastAttachedAt: time,
  lifecycle: lifecycleSchema,

  // atc's short text for why the session is in its state; any length parses, and the reading caps it
  lastMsg: z.string().optional(),
});

// atc's largest transcript page
export const transcriptPageMaxRows = 200;

// The structured result of each atc tool the adapter calls, by tool name.
export const atcToolResults = {
  atc_sessions_list: z.object({ sessions: z.array(sessionSchema).max(10_000) }),

  // the record is read only by the record read, which parses it, so a record atc changes never
  // fails a reading
  atc_session_get: z.object({
    session: readSessionSchema,
    lastActivityAt: time,
    sessionRecord: z.unknown().optional(),
  }),
  atc_session_spawn: sessionSchema,
  atc_session_stop: z.object({ stopped: z.boolean() }),
  atc_session_adopt: z.object({ adopted: z.boolean() }),

  // a target that destroys its hosts answers the first call with a token for a second call
  atc_session_forget: z.union([
    z.object({ confirmToken: text }),
    z.object({ forgotten: z.literal(true) }),
  ]),
  atc_message_send: z.object({ message: text, status: z.string().max(64) }),

  // `more` is true when the page stopped at its limit or its size cap, even at the end of the log
  atc_transcript_read: z.object({
    rows: z.array(transcriptRowSchema).max(transcriptPageMaxRows),
    cursor: z.string().max(4096),
    more: z.boolean(),
  }),
} as const;
