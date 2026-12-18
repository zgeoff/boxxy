import type { Database } from 'bun:sqlite';

export interface DroppedField {
  readonly item: string;
  readonly field: string;
  readonly value: string;
}

// An item an older boxxy stored with a top-level field its item type's schema drops. A caller's own
// filing now refuses that field, so the seed writes the row itself.
export function seedDroppedField(sqlite: Database, input: DroppedField): void {
  sqlite
    .query('UPDATE items SET fields = json_patch(fields, json_object(?, ?)) WHERE key = ?')
    .run(input.field, input.value, input.item);
}
