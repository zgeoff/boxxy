import { isRecord } from '@zgeoff/std';
import invariant from 'tiny-invariant';
import { z } from 'zod';
import { parseJSON } from './parse-json.ts';

// zod's record parse assigns each key, so a key named `__proto__` would set the prototype and
// vanish. Parsing the entries keeps every key as an own property.
const textEntriesSchema = z.array(z.tuple([z.string(), z.string()]));

// a stored JSON object of text values, such as a field bag or what a worker recorded at a start
export function parseTextBag(text: string): Readonly<Record<string, string>> {
  const bag = parseJSON(text);

  invariant(isRecord(bag), 'a stored bag of text is no JSON object');

  return Object.fromEntries(textEntriesSchema.parse(Object.entries(bag)));
}
