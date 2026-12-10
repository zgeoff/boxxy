import type { DeclaredError, ErrorFamily } from '@boxxy/contract';
import { z } from 'zod';

const families = [
  'refused',
  'usage',
  'unavailable',
  'bug',
] as const satisfies readonly ErrorFamily[];

// The data the contract's error map fills on every declared error.
const declaredDataSchema = z.object({
  next: z.string(),
  family: z.enum(families),
  file: z.string().optional(),
  line: z.number().optional(),
});

const refusalSchema = z.object({
  kind: z.literal('refused'),
  code: z.string(),
  message: z.string(),
  data: declaredDataSchema,
});

// The line `@zgeoff/orpc-cli` writes for a refusal.
const refusalLineSchema = z.object({ error: refusalSchema });

// The declared error in a line of stderr, or null for any other failure, such as a refused flag.
export function parseDeclaredError(text: string): DeclaredError | null {
  const parsed = refusalLineSchema.safeParse(parseJSON(text));

  if (!parsed.success) {
    return null;
  }

  const error = parsed.data.error;

  return {
    code: error.code,
    message: error.message,
    next: error.data.next,
    family: error.data.family,
    ...(error.data.file === undefined ? {} : { file: error.data.file }),
    ...(error.data.line === undefined ? {} : { line: error.data.line }),
  };
}

function parseJSON(text: string): unknown {
  try {
    const parsed: unknown = JSON.parse(text);

    return parsed;
  } catch {
    return null;
  }
}
