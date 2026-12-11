import type { Evaluation, Intent } from '@boxxy/engine';

type StartIntent = Extract<Intent, { readonly kind: 'start' }>;

// the start the evaluation wants under the key; null when it wants none, or when the flow faulted
export function findWantedStart(evaluation: Evaluation, key: string): StartIntent | null {
  if (evaluation.faults.length > 0) {
    return null;
  }

  return (
    evaluation.intents.find(
      (intent): intent is StartIntent =>
        intent.kind === 'start' && intent.key === key && intent.state === 'wanted',
    ) ?? null
  );
}
