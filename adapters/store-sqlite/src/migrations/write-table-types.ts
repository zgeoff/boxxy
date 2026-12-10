import { writeFile } from 'node:fs/promises';
import { readTableTypes } from './read-table-types.ts';

const tableTypes = await readTableTypes();

await writeFile(new URL('../types.ts', import.meta.url), tableTypes);
