import type { HistoryState } from './types.ts';

// Keeps each builder's entries off its public type, so a test reads a history only through
// `evaluate`.
export const historyStates = new WeakMap<object, HistoryState>();
