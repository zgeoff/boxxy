import { writeDraftExpiry } from '@boxxy/dispatch';
import type { DispatchStore } from '@boxxy/dispatch';
import type { Clock } from '@zgeoff/std';
import type { Drafts } from './create-drafts.ts';

export interface ExpiryPassDependencies {
  readonly store: DispatchStore;
  readonly drafts: Drafts;
  readonly clock: Clock;
}

// Writes the expiry of each draft that has expired, then forgets the draft. A draft whose write
// throws stays held, so the next pass writes its expiry again.
export function makeExpiryPass(dependencies: ExpiryPassDependencies): () => Promise<void> {
  return async () => {
    const now = dependencies.clock.now();

    for (const expired of dependencies.drafts.collectExpired(now)) {
      await writeDraftExpiry({ store: dependencies.store, tries: expired.tries, now });

      dependencies.drafts.remove(expired.draft.id);
    }
  };
}
