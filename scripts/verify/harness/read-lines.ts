import { z } from 'zod';

// A fact names its item, or null when it is about none, such as a refused `item list`; a report
// names its item, and the reporter writes a bound fact under `fact`.
const lineSchema = z.looseObject({
  item: z.string().nullable().optional(),
  fact: z.looseObject({ item: z.string().optional() }).optional(),
});

// each line of a JSON-lines file, or only those about the item; a file not written yet holds none
export async function readLines(file: string, item: string | undefined): Promise<unknown[]> {
  const text = await Bun.file(file)
    .text()
    .catch((error: unknown) => {
      if (isMissingFileError(error)) {
        return '';
      }

      throw error;
    });

  const lines = text
    .split('\n')
    .filter((line) => line !== '')
    .map((line) => lineSchema.parse(JSON.parse(line)));

  return item === undefined
    ? lines
    : lines.filter((line) => (line.fact?.item ?? line.item) === item);
}

function isMissingFileError(error: unknown): boolean {
  return error instanceof Error && 'code' in error && error.code === 'ENOENT';
}
