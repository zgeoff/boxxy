import type { DesignMode, ItemFields } from '../types.ts';

// An item that sets no design mode runs in agent mode.
export function getDesignMode(fields: ItemFields): DesignMode {
  return fields.designMode ?? 'agent';
}
