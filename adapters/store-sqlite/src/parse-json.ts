export function parseJSON(text: string): unknown {
  const value: unknown = JSON.parse(text);

  return value;
}
