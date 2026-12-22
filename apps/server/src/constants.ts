// the time between the end of one pass of the outbox's sender and the start of the next
export const sendIntervalMs = 1000;

// the time between the end of one pass of dispatch and the start of the next
export const dispatchIntervalMs = 200;

// how long a dispatch pass waits on a worker's forget before it records the forget as failed
export const forgetDeadlineMs = 60 * 1000;

// how long a dispatch pass waits on a worker's stop of an attempt whose version the server lost
// before it returns the attempt anyway
export const stopDeadlineMs = 60 * 1000;

// how long the server's stop waits on a write that outlived its dispatch pass
export const backgroundStopMs = 5000;

// the most facts in one batch to a sink, and in one read for a reporter
export const outboxBatchSize = 100;

// how long a connection may send nothing before the server closes it, as Bun counts it
export const idleTimeoutSeconds = 10;

// the path the contract's procedures are served under, which the CLI calls
export const rpcPrefix = '/rpc';

// how long a draft lasts after its put
export const draftLifetimeMs = 24 * 60 * 60 * 1000;

// the most drafts the server holds that have not expired
export const maxDrafts = 20;
