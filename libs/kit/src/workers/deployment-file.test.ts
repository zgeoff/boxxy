import { expect, test } from 'bun:test';
import { z } from 'zod';
import { deploymentFile } from './deployment-file.ts';

test('it builds a text schema that parses a path', () => {
  const schema = deploymentFile();

  expect(schema.parse('prompts/draft-v1.md')).toBe('prompts/draft-v1.md');
});

test('it marks the setting as a deployment file in the JSON Schema of its settings', () => {
  const settings = z.object({ prompt: deploymentFile(), model: z.string() });
  const jsonSchema = z.toJSONSchema(settings);

  expect(jsonSchema.properties).toStrictEqual({
    prompt: { type: 'string', deploymentFile: true },
    model: { type: 'string' },
  });
});
