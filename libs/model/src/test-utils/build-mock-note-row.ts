import { faker } from '@faker-js/faker';
import { brandSchemas } from '../rows/brand-schemas.ts';
import type { NoteRow } from '../types.ts';

// The first note of a random item, written by the owner.
export function buildMockNoteRow(overrides: Partial<NoteRow> = {}): NoteRow {
  return {
    item: brandSchemas.itemId.parse(faker.string.uuid({ version: 7 })),
    seq: 1,
    text: faker.lorem.sentence(),
    by: 'boxxy:owner:local',
    at: brandSchemas.instant.parse(faker.number.int({ max: 1_800_000_000_000 })),
    ...overrides,
  };
}
