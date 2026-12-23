import type { AttemptState } from '../types.ts';

export function isAttemptOpen(state: AttemptState): boolean {
  return (
    state === 'starting' || state === 'reconciling' || state === 'running' || state === 'closing'
  );
}
