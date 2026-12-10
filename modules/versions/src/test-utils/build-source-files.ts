// A deployment's source files, path to bytes, from path to text.
export function buildSourceFiles(texts: Readonly<Record<string, string>>): Map<string, Uint8Array> {
  const encoder = new TextEncoder();

  return new Map(Object.entries(texts).map(([path, text]) => [path, encoder.encode(text)]));
}
