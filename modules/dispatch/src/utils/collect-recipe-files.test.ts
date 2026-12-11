import { expect, test } from 'bun:test';
import { buildMockVersion } from '../test-utils/build-mock-version.ts';
import { collectRecipeFiles } from './collect-recipe-files.ts';

test('it collects each file under a folder the recipe names, and no other recipe’s files', () => {
  const version = buildMockVersion({
    files: new Map([
      ['skills/build/SKILL.md', 'Build skill.'],
      ['skills/build/notes.md', 'Notes.'],
      ['skills/builder.md', 'Another file.'],
      ['prompts/review.md', 'Review the fix.'],
    ]),
    deploymentFiles: [
      { recipe: 'build-v1', path: 'skills/build' },
      { recipe: 'review-v1', path: 'prompts/review.md' },
    ],
  });

  expect(collectRecipeFiles(version, 'build-v1')).toStrictEqual({
    'skills/build/SKILL.md': 'Build skill.',
    'skills/build/notes.md': 'Notes.',
  });
});
