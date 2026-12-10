// A stored key as the flow wrote it: a try item's filing key loses its try's scope, and every other
// key stays as it is.
export function toUnscopedKey(tryID: string | null, key: string): string {
  const scope = `${tryID}/`;

  return tryID !== null && key.startsWith(scope) ? key.slice(scope.length) : key;
}
