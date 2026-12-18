import type { Database } from 'bun:sqlite';

export interface BodyInFields {
  readonly item: string;
  readonly body: string;
}

// An item an older boxxy stored with its text in `fields.body`. Every filing now refuses that key,
// so no code in the repo makes this state, and the seed writes the row itself.
export function seedBodyInFields(sqlite: Database, input: BodyInFields): void {
  sqlite
    .query("UPDATE items SET fields = json_set(fields, '$.body', ?) WHERE key = ?")
    .run(input.body, input.item);
}
