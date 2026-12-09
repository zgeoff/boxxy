import { z } from 'zod';

// The mark travels in the schema's metadata, so it survives the conversion to JSON Schema that a
// version stores.
export function deploymentFile(): z.ZodString {
  return z.string().meta({ deploymentFile: true });
}
