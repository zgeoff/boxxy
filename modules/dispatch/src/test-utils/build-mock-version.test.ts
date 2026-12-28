import { expect, test } from 'bun:test';
import { buildMockVersion } from './build-mock-version.ts';

test('it builds a version with the overrides given, the manifest merged part by part', () => {
  expect(
    buildMockVersion({ hash: 'v-hash-2', manifest: { pluginSettings: { agents: { pin: 'a1' } } } }),
  ).toStrictEqual({
    hash: 'v-hash-2',
    files: new Map([['prompts/build.md', 'Build the fix.']]),
    deploymentFiles: [{ recipe: 'build-v1', path: 'prompts/build.md' }],
    manifest: {
      itemTypes: [{ name: 'bug', flow: 'fix', fields: {} }],
      recipes: [
        {
          name: 'build-v1',
          step: 'build',
          worker: 'agent',
          runs: null,
          canContinue: false,
          settings: { prompt: 'prompts/build.md' },
          attempts: 2,
          returnedMax: null,
          again: [],
          timeoutMinutes: 30,
        },
      ],
      reporters: [],
      limits: [],
      pools: [{ name: 'all', takes: {} }],
      sources: [],
      pluginSettings: { agents: { pin: 'a1' } },
      contracts: {
        steps: {
          build: {
            input: { type: 'object' },
            outcomes: { built: { type: 'object', properties: { head: { type: 'string' } } } },
          },
        },
        receives: {},
      },
      startOutcomes: {
        build: {
          built: {
            $schema: 'http://json-schema.org/draft-07/schema#',
            type: 'object',
            properties: { head: { type: 'string' } },
          },
        },
      },
      messageInputSchemas: {},
    },
  });
});
