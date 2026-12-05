import { z } from 'zod';
import { brandSchemas } from '../rows/brand-schemas.ts';
import { acceptanceDraftSchema } from './acceptance-draft-schema.ts';
import type { OpenItem } from './types.ts';

export const openItemSchema = z.object({
  kind: brandSchemas.itemKindName,
  title: z.string().min(1),
  body: z.string(),
  repo: brandSchemas.repoName.exactOptional(),
  security: z.boolean().exactOptional(),
  acceptance: acceptanceDraftSchema.exactOptional(),
}) satisfies z.ZodType<OpenItem>;
