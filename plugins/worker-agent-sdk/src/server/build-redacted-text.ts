// The text with each of the values replaced, so no value of an agent's environment reaches a fact.
export function buildRedactedText(text: string, values: readonly string[]): string {
  return values
    .filter((value) => value.length > 0)
    .reduce((redacted, value) => redacted.replaceAll(value, '[redacted]'), text);
}
