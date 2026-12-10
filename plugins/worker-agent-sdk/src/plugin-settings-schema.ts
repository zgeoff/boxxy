import { z } from 'zod';

// The repo that holds each skill at `skills/<name>`, such as `acme/skills`, and the commit to copy
// them from; null when the deployment sets none.
export const pluginSettingsSchema = z
  .object({ skills: z.object({ source: z.string(), ref: z.string() }) })
  .nullable()
  .default(null);
