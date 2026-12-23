import type { AnyItemType, ItemBase } from '@boxxy/kit';

// The item's fields as its type's schema parses them, defaults included, as plain data that can leave
// the process. A field that a transform turns into a function keeps its stored value.
export async function resolveItemFields(
  itemType: Pick<AnyItemType, 'name' | 'schema'>,
  item: Pick<ItemBase, 'fields'>,
): Promise<Readonly<Record<string, unknown>>> {
  const stored = new Map<string, unknown>(Object.entries(item.fields));

  // the parse gets a copy, because a transform can change the value it is given
  const typed = await itemType.schema.safeParseAsync(structuredClone(item.fields));

  if (!typed.success) {
    throw new Error(`the item type ${itemType.name} refused fields that it took before`);
  }

  const plain = Object.entries(typed.data).map(([name, value]) => {
    try {
      return [name, structuredClone(value)] as const;
    } catch {
      return [name, stored.get(name)] as const;
    }
  });

  return Object.fromEntries(plain);
}
