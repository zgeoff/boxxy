import type { Evaluation, Intent } from '@boxxy/engine';

type StartIntent = Extract<Intent, { readonly kind: 'start' }>;

// The start the evaluation wants under the key, as the refresh would claim it. Null when the flow
// faulted, ended the item, or cancels the key in the same evaluation, since each of those discards
// the start.
export function findWantedStart(evaluation: Evaluation, key: string): StartIntent | null {
  if (evaluation.faults.length > 0 || evaluation.verdict.kind === 'end') {
    return null;
  }

  const isCancelled = evaluation.intents.some(
    (intent) => intent.kind === 'cancel' && intent.key === key,
  );

  if (isCancelled) {
    return null;
  }

  return (
    evaluation.intents.find(
      (intent): intent is StartIntent =>
        intent.kind === 'start' && intent.key === key && intent.state === 'wanted',
    ) ?? null
  );
}
