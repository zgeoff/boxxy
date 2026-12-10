import type { FieldBag } from '../types.ts';

export interface FieldBagInput {
  readonly itemType: string;
  readonly itemFields: Readonly<Record<string, unknown>>;
  readonly startFields: Readonly<Record<string, string>>;
  readonly step: string;
  readonly recipe: string;
  readonly worker: string;
  readonly runsOn: 'live' | 'draft';
}

// The item's text, number and boolean fields as text, then the start's fields, then the run's own
// names, so a later one wins over an earlier field of the same name.
export function buildFieldBag(input: FieldBagInput): FieldBag {
  const itemFields = Object.entries(input.itemFields).flatMap(([name, value]) =>
    typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean'
      ? [[name, String(value)] as const]
      : [],
  );

  return {
    ...Object.fromEntries(itemFields),
    ...input.startFields,
    type: input.itemType,
    step: input.step,
    recipe: input.recipe,
    worker: input.worker,
    version: input.runsOn,
  };
}
