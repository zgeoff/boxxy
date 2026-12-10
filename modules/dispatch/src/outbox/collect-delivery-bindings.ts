import type { Version } from '@boxxy/engine';
import type { StoredItem } from '../types.ts';
import type { BindableFact, DeliveryBinding } from './types.ts';

export interface DeliveryBindingsInput {
  readonly fact: BindableFact;

  // the item the fact is about
  readonly item: StoredItem;

  // the version the item runs on
  readonly version: Version;
  readonly reporter: string;
}

// Each binding of the fact to the reporter in the item's flow: a report by its name, and one of
// boxxy's own facts by its type.
export function collectDeliveryBindings(input: DeliveryBindingsInput): DeliveryBinding[] {
  const report = input.fact.type === 'report.sent' ? input.fact.report : input.fact.type;

  return input.version.manifest.reporters
    .filter(
      (binding) =>
        binding.flow === input.item.flow &&
        binding.report === report &&
        binding.reporter === input.reporter,
    )
    .map((binding) => ({ itemType: input.item.type, settings: binding.settings }));
}
