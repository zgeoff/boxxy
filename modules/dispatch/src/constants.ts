// the reason a try item holds with once its draft expires
export const draftExpiredReason = 'draft expired';

// How many evaluations of one item in a row may run out of time before the item holds, or a filing
// is refused. A loaded machine can time out a flow with nothing wrong in it, so it runs again. A
// flow that times out every time still ends held or refused, so a person sees it.
export const maxEvaluationTimeouts = 3;
