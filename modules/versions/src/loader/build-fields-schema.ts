import { isDroppingUnknownKeys } from '@boxxy/engine';
import type { JsonSchema } from '@boxxy/kit';
import { isRecord } from '@zgeoff/std';
import { z } from 'zod';

// Closes the root to match filing's refusal. A root `$ref` has no properties to close, and closing
// a root that a `$ref` to `#` repeats would close nested objects that filing leaves open.
export function buildFieldsSchema(schema: z.ZodObject): JsonSchema {
  const fields = z.toJSONSchema(schema, { io: 'input', unrepresentable: 'any' });

  if (!isDroppingUnknownKeys(schema) || fields.$ref !== undefined || isReferencingRoot(fields)) {
    return fields;
  }

  return { ...fields, additionalProperties: false };
}

// keywords whose values are instance data, never a schema, so a `$ref` inside one is data
const dataKeywords = new Set(['const', 'default', 'enum', 'examples']);

// keywords whose values map names, such as field names, to schemas
const schemaMaps = new Set(['properties', 'patternProperties', '$defs', 'definitions']);

function isReferencingRoot(value: unknown): boolean {
  if (Array.isArray(value)) {
    return value.some((member) => isReferencingRoot(member));
  }

  if (!isRecord(value)) {
    return false;
  }

  return Object.entries(value).some(([key, member]: [string, unknown]) => {
    if (key === '$ref') {
      return member === '#';
    }

    if (schemaMaps.has(key) && isRecord(member)) {
      return Object.values(member).some((schema) => isReferencingRoot(schema));
    }

    return !dataKeywords.has(key) && isReferencingRoot(member);
  });
}
