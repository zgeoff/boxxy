import { z } from 'zod';
import { repoNameSchema } from './repo-name-schema.ts';

// The repo that holds each skill at `skills/<name>`, such as `acme/skills`, and the commit to copy
// them from; null when the deployment sets none.
export const pluginSettingsSchema = z
  .object({
    skills: z.object({
      source: repoNameSchema,
      ref: z.string().regex(/^[0-9a-f]{40}$/u, 'a skills pin is a full commit hash'),
    }),
  })
  .nullable()
  .default(null);
