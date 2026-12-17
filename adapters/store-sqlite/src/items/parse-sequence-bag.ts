import { isRecord } from '@zgeoff/std';
import invariant from 'tiny-invariant';
import { z } from 'zod';
import { parseJSON } from '../parse-json.ts';

// Parsing the entries keeps a key named `__proto__`, which zod's record parse would drop.
const sequenceEntriesSchema = z.array(z.tuple([z.string(), z.number()]));

export function parseSequenceBag(text: string): ReadonlyMap<string, number> {
  const bag = parseJSON(text);

  invariant(isRecord(bag), 'a stored bag of sequences is no JSON object');

  return new Map(sequenceEntriesSchema.parse(Object.entries(bag)));
}
