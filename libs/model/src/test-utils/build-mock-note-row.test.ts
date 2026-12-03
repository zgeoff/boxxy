import { expect, test } from 'bun:test';
import { buildMockNoteRow } from './build-mock-note-row.ts';

test('it builds a default note row', () => {
  const built: unknown = buildMockNoteRow();

  expect(built).toStrictEqual({
    item: expect.stringMatching(/^[0-9a-f-]{36}$/u),
    seq: 1,
    text: expect.any(String),
    by: 'boxxy:owner:local',
    at: expect.any(Number),
  });
});

test('it applies overrides on top of the defaults', () => {
  const note = buildMockNoteRow({ seq: 4, text: 'Ask first.' });

  expect(note).toStrictEqual(expect.objectContaining({ seq: 4, text: 'Ask first.' }));
});
