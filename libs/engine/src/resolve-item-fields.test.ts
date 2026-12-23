import { expect, test } from 'bun:test';
import { z } from 'zod';
import { resolveItemFields } from './resolve-item-fields.ts';

test('it fills in each default and applies each transform', async () => {
  const schema = z.object({
    repo: z.string().default('core'),
    labels: z.array(z.string()).default([]),
    team: z.string().toLowerCase(),
  });

  const fields = await resolveItemFields({ name: 'note', schema }, { fields: { team: 'Web' } });

  expect(fields).toStrictEqual({ repo: 'core', labels: [], team: 'web' });
});

test('it leaves out a field that the schema drops', async () => {
  const fields = await resolveItemFields(
    { name: 'note', schema: z.object({ brief: z.string() }) },
    { fields: { brief: 'hi', repo: 'core' } },
  );

  expect(fields).toStrictEqual({ brief: 'hi' });
});

test('it keeps the stored value of a field that a transform turns into a function', async () => {
  const schema = z.object({ brief: z.string().transform((brief) => () => brief) });

  const fields = await resolveItemFields({ name: 'note', schema }, { fields: { brief: 'hi' } });

  expect(fields).toStrictEqual({ brief: 'hi' });
});

test('it leaves the stored fields as they were when a transform changes its input', async () => {
  const item = { fields: { place: { repo: 'core' } } };
  const place = z.custom<object>().transform((value) => Object.assign(value, { repo: 'web' }));

  await resolveItemFields({ name: 'note', schema: z.object({ place }) }, item);

  expect(item).toStrictEqual({ fields: { place: { repo: 'core' } } });
});
