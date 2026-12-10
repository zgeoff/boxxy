import { isRecord } from '@zgeoff/std';
import type { CallTarget } from '../types.ts';

// What a call names, read from the contract's input fields: `item` names an item, `type` an item
// type, and `key` beside `item` names one of the item's runs.
export function pickCallTarget(input: unknown): CallTarget {
  if (!isRecord(input)) {
    return {};
  }

  const item = typeof input['item'] === 'string' ? input['item'] : undefined;
  const itemType = typeof input['type'] === 'string' ? input['type'] : undefined;
  const run = item !== undefined && typeof input['key'] === 'string' ? input['key'] : undefined;

  return {
    ...(item === undefined ? {} : { item }),
    ...(itemType === undefined ? {} : { itemType }),
    ...(run === undefined ? {} : { run }),
  };
}
