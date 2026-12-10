import type { DispatchStore } from '@boxxy/dispatch';
import type { CallRefused } from '@boxxy/model';
import type { Clock } from '@zgeoff/std';

export interface CallRefusedWrite {
  readonly store: DispatchStore;
  readonly clock: Clock;

  // the live version's hash; empty before the first put makes a version live
  readonly version: string;
  readonly refused: Pick<CallRefused, 'name' | 'caller' | 'target' | 'reason'>;
}

// The one write of `call.refused`, in a transaction of its own: a refused call changes nothing else.
export function writeCallRefused(write: CallRefusedWrite): Promise<void> {
  return write.store.withTransaction(async (transaction) => {
    await transaction.writeFact({
      fact: {
        type: 'call.refused',
        item: write.refused.target.item ?? null,
        version: write.version,
        try: false,
        ...write.refused,
      },
      at: write.clock.now(),
    });
  });
}
