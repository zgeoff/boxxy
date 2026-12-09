import type { z } from 'zod';
import type { ItemType } from '../types.ts';

export function defineItemType<const Name extends string, Schema extends z.ZodObject>(
  itemType: ItemType<Name, Schema>,
): ItemType<Name, Schema> {
  return itemType;
}
