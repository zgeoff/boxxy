import { readFile } from 'node:fs/promises';
import type { AnyFlow } from '@boxxy/kit';
import type { HistoryEntry } from '@boxxy/model';
import { settledSchema } from '@boxxy/model';
import { z } from 'zod';
import { buildHistoryBuilder } from './build-history-builder.ts';
import type { LoadedHistory } from './types.ts';

const sequenceSchema = z.number().int().positive();

// JSON leaves out a key whose value is undefined, such as the value of an item that ended with none.
// zod types an optional schema's key as optional, and the transform types it as required again.
const valueSchema = z
  .unknown()
  .optional()
  .transform((value) => value);

const historyEntrySchema = z.discriminatedUnion('kind', [
  z.object({
    kind: z.literal('attempt'),
    sequence: sequenceSchema,
    key: z.string(),
    step: z.string(),
    recipe: z.string(),
    version: z.string(),
    attemptId: z.string(),
    attempt: z.number().int().positive(),
    input: valueSchema,
    settled: settledSchema,
    value: valueSchema,
  }),
  z.object({
    kind: z.literal('cancel'),
    sequence: sequenceSchema,
    key: z.string(),
    step: z.string(),
  }),
  z.object({
    kind: z.literal('filed-item-ended'),
    sequence: sequenceSchema,
    key: z.string(),
    reason: z.string(),
    value: valueSchema,
  }),
  z.object({ kind: z.literal('retry'), sequence: sequenceSchema, key: z.string() }),
  z.object({
    kind: z.literal('report'),
    sequence: sequenceSchema,
    key: z.string(),
    report: z.string(),
  }),
  z.object({
    kind: z.literal('message'),
    sequence: sequenceSchema,
    name: z.string(),
    value: valueSchema,
    by: z.string(),
  }),
  z.object({ kind: z.literal('close'), sequence: sequenceSchema, reason: z.string() }),
]) satisfies z.ZodType<HistoryEntry>;

const fieldsSchema = z.record(z.string(), z.unknown());

// what `boxxy history pull` writes: the item as the store holds it, and its entries in order
const fixtureSchema = z.object({
  item: z.object({
    key: z.string(),
    type: z.string(),
    title: z.string(),
    body: z.string(),
    fields: fieldsSchema,
  }),
  entries: historyEntrySchema.array(),
});

// Reads a fixture file, relative to the working directory, into the item and a history builder that
// starts with the file's entries.
export async function loadHistory<K extends AnyFlow>(
  flow: K,
  path: string,
): Promise<LoadedHistory<K>> {
  const text = await readFile(path, 'utf8');

  const fixture = fixtureSchema.parse(JSON.parse(text));

  return {
    item: fixture.item,
    history: buildHistoryBuilder(flow, {
      entries: fixture.entries,
      going: [],
      deferredValues: new Map(),
    }),
  };
}
