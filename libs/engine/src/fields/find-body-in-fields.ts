// An item's text lives in its top-level body alone, so fields with a `body` key are refused before
// any schema can let the key through.
export function findBodyInFields(fields: object): string | null {
  if (!Object.hasOwn(fields, 'body')) {
    return null;
  }

  return "fields.body: put the item's text in the top-level body field, the item's one body";
}
