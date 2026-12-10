import { defineReporter } from '@boxxy/kit';
import { z } from 'zod';

export const jsonlFile = defineReporter({ name: 'jsonl-file', settings: z.object({}) });
