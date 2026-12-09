import { z } from 'zod';

export const anyValueSchema = z
  .unknown()
  .refine((value) => value !== undefined, 'Give the value, or null for no value.');
