// What the sender reports of the outbox. The wire schema in `@boxxy/contract` holds the same fields,
// with each time as an ISO string; a test there keeps the two in step.
export interface OutboxStatus {
  sink: 'pepys' | 'none';
  state: 'idle' | 'sending' | 'backing-off' | 'blocked' | 'off';
  unsent: number;
  parked: number;

  // minutes since the oldest unsent row was written; null when no row is unsent
  lag: number | null;

  // the first answer that was not `stored`, since the last `stored`
  failingSince: number | null;
  nextTryAt: number | null;
  lastError: {
    kind: 'retry' | 'refused-batch' | 'refused-sink';
    status: number | null;
    message: string;
    at: number;
  } | null;
  lastStoredAt: number | null;
}
