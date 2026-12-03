import { expect, test } from 'bun:test';
import { transcriptRowSchema } from './transcript-row-schema.ts';

test('it parses a row as atc returns it', () => {
  const row = {
    role: 'assistant',
    text: 'I ran the tests.',
    tools: [{ name: 'Bash', input: 'bun test' }],
    at: 1_700_000_000_000,
  };

  const parsed: unknown = transcriptRowSchema.parse(row);

  expect(parsed).toStrictEqual(row);
});

test('it parses a row whose log holds no time', () => {
  const row = { role: 'user', text: 'Build the widget.', tools: [], at: null };
  const parsed: unknown = transcriptRowSchema.parse(row);

  expect(parsed).toStrictEqual(row);
});

test.each([
  ['a role atc does not send', { role: 'system', text: 'x', tools: [], at: null }],
  ['a text over 1 MiB', { role: 'user', text: 'x'.repeat(1_048_577), tools: [], at: null }],
  [
    'more than 1000 tool uses',
    {
      role: 'assistant',
      text: 'x',
      tools: Array.from({ length: 1001 }, () => ({ name: 'Read', input: 'a.ts' })),
      at: null,
    },
  ],
])('it refuses %s', (_label, row) => {
  expect(transcriptRowSchema.safeParse(row).success).toBe(false);
});
