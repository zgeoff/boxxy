import { z } from 'zod';
import { openStoreDatabase } from '../open-store-database.ts';

const tableNamesSchema = z.array(z.object({ name: z.string() }));

const columnsSchema = z.array(
  z.object({
    name: z.string(),
    type: z.enum(['TEXT', 'INTEGER', 'BLOB']),
    notnull: z.literal([0, 1]),
  }),
);

// Migrates an empty store in memory and writes the TypeScript text of every table it holds, as
// Kysely reads and writes them.
export async function readTableTypes(): Promise<string> {
  const sqlite = await openStoreDatabase(':memory:');

  try {
    const tableRows = sqlite
      .query(
        "SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'kysely_%' AND name NOT LIKE 'sqlite_%' ORDER BY rowid",
      )
      .all();

    const tables = tableNamesSchema.parse(tableRows).map((table) => {
      const columnRows = sqlite.query(`PRAGMA table_info("${table.name}")`).all();

      return { name: table.name, columns: columnsSchema.parse(columnRows) };
    });

    return buildTableTypes(tables);
  } finally {
    sqlite.close();
  }
}

interface TableColumns {
  readonly name: string;
  readonly columns: z.output<typeof columnsSchema>;
}

const columnTypes = { TEXT: 'string', INTEGER: 'number', BLOB: 'Uint8Array' } as const;

function buildTableTypes(tables: readonly TableColumns[]): string {
  const lines = tables.flatMap((table) => [
    `  readonly ${table.name}: {`,
    ...table.columns.map(
      (column) =>
        `    readonly ${column.name}: ${columnTypes[column.type]}${column.notnull === 1 ? '' : ' | null'};`,
    ),
    '  };',
  ]);

  return [
    '// The tables as Kysely reads and writes them, written from the migrations by',
    '// `bun run generate`. Times are ms since the epoch, and each json column holds JSON text.',
    'export interface StoreTables {',
    ...lines,
    '}',
    '',
  ].join('\n');
}
