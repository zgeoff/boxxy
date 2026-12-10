// The text with each of the values replaced, so no value of an agent's environment reaches a fact.
export function buildRedactedText(text: string, values: readonly string[]): string {
  // Longest first: a shorter value inside a longer one would otherwise break the longer one's match.
  return values
    .filter((value) => value.length > 0)
    .toSorted((first, second) => second.length - first.length)
    .reduce((redacted, value) => redacted.replaceAll(value, '[redacted]'), text);
}
