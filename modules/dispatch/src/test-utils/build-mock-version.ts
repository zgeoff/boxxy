import type { DeploymentManifest, Version } from '@boxxy/engine';

export interface MockVersionOverrides extends Partial<Omit<Version, 'manifest'>> {
  readonly manifest?: Partial<DeploymentManifest>;
}

// A version of a deployment with a `bug` item type on the `fix` flow, whose `build-v1` recipe runs
// the `build` step on the `agent` worker with the prompt `prompts/build.md`.
export function buildMockVersion(overrides: MockVersionOverrides = {}): Version {
  return {
    hash: 'v-hash-1',
    files: new Map([['prompts/build.md', 'Build the fix.']]),
    deploymentFiles: [{ recipe: 'build-v1', path: 'prompts/build.md' }],
    ...overrides,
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
      pluginSettings: {},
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
      ...overrides.manifest,
    },
  };
}
