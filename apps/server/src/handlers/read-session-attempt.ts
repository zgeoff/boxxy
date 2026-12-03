import { pickCallAttempt } from '@boxxy/dispatch';
import type { AttemptRow } from '@boxxy/model';
import type { ProvenCall, ServerDeps } from '../types.ts';

// The latest attempt of the proven session, when its own row holds the proven caller.
export async function readSessionAttempt(
  deps: ServerDeps,
  call: ProvenCall | null,
): Promise<AttemptRow | null> {
  if (call === null) {
    return null;
  }

  const latest = await deps.store.read((tx) => tx.findAttemptBySession(call.session));

  if (latest === null) {
    return null;
  }

  const picked = pickCallAttempt(latest, { ...call, attempt: latest.id });

  return picked.kind === 'attempt' ? picked.attempt : null;
}
