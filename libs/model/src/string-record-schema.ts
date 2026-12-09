import { z } from 'zod';

// zod drops a `__proto__` key from a parsed record, because assigning it to a plain object sets the
// prototype, so the parse refuses the key rather than lose the entry with no error.
export const stringRecordSchema = z
  .unknown()
  .refine(
    (input) => typeof input !== 'object' || input === null || !Object.hasOwn(input, '__proto__'),
    { message: 'Use a key other than __proto__.', path: ['__proto__'] },
  )
  .pipe(z.record(z.string(), z.string()));
