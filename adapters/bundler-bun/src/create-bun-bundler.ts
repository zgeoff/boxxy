import path from 'node:path';
import type { Bundler } from '@boxxy/model';
import { deploymentEntry } from './constants.ts';

export interface BunBundlerOptions {
  // each plug-in a deployment may import, by package name, to the file of its declaration entry
  readonly plugins: ReadonlyMap<string, string>;
}

// a folder no host has, so the files resolve only among themselves
const sourceRoot = '/boxxy-deployment';

const sharedModules = new Set(['@boxxy/kit', 'zod']);

// Bundles a deployment into one CommonJS module. The kit and zod stay imports, which the evaluator
// answers with its own copies. Every other import is a plug-in's declaration entry, which the
// bundle holds, or the deployment's own file.
export function createBunBundler(options: BunBundlerOptions): Bundler {
  return {
    bundle: async (files) => {
      if (!files.has(deploymentEntry)) {
        return { ok: false, failure: [`the deployment's files have no ${deploymentEntry}`] };
      }

      const refused: string[] = [];

      const built = await Bun.build({
        entrypoints: [path.join(sourceRoot, deploymentEntry)],
        files: Object.fromEntries(
          [...files].map(([file, bytes]) => [path.join(sourceRoot, file), bytes]),
        ),
        format: 'cjs',

        // the browser target adds no runtime import of Node's modules to the bundle
        target: 'browser',

        // whitespace minifying also drops the path comments, which hold the build's folder, so the
        // same files give the same bytes in any folder
        minify: { whitespace: true },
        throw: false,
        plugins: [
          {
            name: 'deployment-imports',
            setup: (build) => {
              build.onResolve({ filter: /^[^./]/u }, (args) => {
                if (sharedModules.has(args.path)) {
                  return { path: args.path, external: true };
                }

                const plugin = options.plugins.get(args.path);

                if (plugin !== undefined) {
                  return { path: plugin };
                }

                refused.push(
                  `${formatImporter(args.importer)} imports ${args.path}, which is not the kit, zod or a plug-in`,
                );

                return { path: args.path, external: true };
              });

              build.onResolve({ filter: /^[./]/u }, (args) => {
                // A plug-in's own imports, on disk, resolve as Bun resolves them. The entry point
                // has no importer, and its absolute path is in the source.
                if (!isInSource(args.importer)) {
                  return isInSource(args.path) ? { path: args.path } : null;
                }

                const resolved = path.resolve(path.dirname(args.importer), args.path);

                if (isInSource(resolved)) {
                  return { path: resolved };
                }

                refused.push(
                  `${formatImporter(args.importer)} imports ${args.path}, which is outside the deployment's files`,
                );

                return { path: args.path, external: true };
              });
            },
          },
        ],
      });

      const [output] = built.outputs;

      if (!built.success || output === undefined) {
        return { ok: false, failure: built.logs.map(String) };
      }

      if (refused.length > 0) {
        return { ok: false, failure: refused };
      }

      const bundle = await output.arrayBuffer();

      return { ok: true, value: new Uint8Array(bundle) };
    },
  };
}

function formatImporter(importer: string): string {
  return isInSource(importer) ? path.relative(sourceRoot, importer) : importer;
}

function isInSource(file: string): boolean {
  return file.startsWith(`${sourceRoot}/`);
}
