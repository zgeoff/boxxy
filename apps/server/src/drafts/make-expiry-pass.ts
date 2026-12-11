import { writeDraftExpiry } from '@boxxy/dispatch';
import type { DispatchStore } from '@boxxy/dispatch';
import type { Clock } from '@zgeoff/std';
import type { Drafts } from './create-drafts.ts';

export interface ExpiryPassDependencies {
  readonly store: DispatchStore;
  readonly drafts: Drafts;
  readonly clock: Clock;
}

// Writes the expiry of each try whose draft has expired, then forgets the tries. When the write
// throws, the tries stay held, so the next pass writes their expiry again.
export function makeExpiryPass(dependencies: ExpiryPassDependencies): () => Promise<void> {
  return async () => {
    const now = dependencies.clock.now();
    const tries = dependencies.drafts.collectExpiredTries(now);

    if (tries.length === 0) {
      return;
    }

    await writeDraftExpiry({ store: dependencies.store, tries, now });

    dependencies.drafts.removeTries(tries);
  };
}
