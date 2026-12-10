import { definePlugin } from '@boxxy/kit';
import { jsonlFile } from './jsonl-file.ts';

export const reporterJsonlPlugin = definePlugin({ name: 'reporter-jsonl', reporters: [jsonlFile] });
