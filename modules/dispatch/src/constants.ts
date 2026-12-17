// the reason a try item holds with once its draft expires
export const draftExpiredReason = 'draft expired';

// How many evaluations of one item in a row may run out of time before the item holds. An
// evaluation can pass the time limit on a loaded machine with nothing wrong in its flow, so the
// item is evaluated again. A flow that times out every time still ends held, so an owner sees it.
export const maxEvaluationTimeouts = 3;
