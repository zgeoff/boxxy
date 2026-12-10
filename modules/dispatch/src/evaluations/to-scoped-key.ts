// A try item's filing key, as the store holds it, so a try's filing never binds to a live item or
// another try's. Every other item's filing key is stored as the flow wrote it.
export function toScopedKey(tryID: string | null, key: string): string {
  return tryID === null ? key : `${tryID}/${key}`;
}
