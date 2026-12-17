// The call takes these beside `fields`, so a caller who puts one in `fields` hears where it goes.
const besideFields = new Set(['title', 'body']);

// one line per unknown key, as `fields.repo: the item type has no field repo`
export function formatUnknownFields(root: string, keys: readonly string[]): string[] {
  return keys.map((key) => {
    const issue = `${root}.${key}: the item type has no field ${key}`;

    return besideFields.has(key) ? `${issue}; pass ${key} beside fields` : issue;
  });
}
