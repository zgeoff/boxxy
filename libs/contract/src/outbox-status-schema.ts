import { z } from 'zod';

const count = z.number().int();
const time = z.iso.datetime({ offset: true });

const outboxLastError = z.object({
  kind: z.enum(['retry', 'refused-batch', 'refused-sink']),
  status: count.nullable(),
  message: z.string(),
  at: time,
});

export const outboxStatusSchema = z.object({
  sink: z.enum(['pepys', 'none']),
  state: z.enum(['idle', 'sending', 'backing-off', 'blocked', 'off']),
  unsent: count,
  parked: count,
  lag: z.number().nullable(),
  failingSince: time.nullable(),
  nextTryAt: time.nullable(),
  lastError: outboxLastError.nullable(),
  lastStoredAt: time.nullable(),
});
