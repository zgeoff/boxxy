import path from 'node:path';
import type { Bundler } from '@boxxy/model';
import type { BuildConfig } from 'bun';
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

      const sourcePaths = new Set([...files.keys()].map((file) => path.join(sourceRoot, file)));

      // Bun reads `macros`, but its types leave the option out, and they refuse it in a literal that
      // is passed straight to the build.
      const config = {
        entrypoints: [path.join(sourceRoot, deploymentEntry)],
        files: Object.fromEntries(
          [...files].map(([file, bytes]) => [
            path.join(sourceRoot, file),
            file === deploymentEntry ? toCommentedHashbang(bytes) : bytes,
          ]),
        ),
        format: 'cjs',

        // the browser target adds no runtime import of Node's modules to the bundle
        target: 'browser',

        // whitespace minifying also drops the path comments, which hold the build's folder, so the
        // same files give the same bytes in any folder
        minify: { whitespace: true },
        throw: false,

        // only the evaluator may run submitted code
        macros: false,
        plugins: [
          {
            name: 'deployment-imports',
            setup: (build) => {
              build.onResolve({ filter: /^[^./]/u }, (args) => {
                if (sharedModules.has(args.path)) {
                  // A dynamic import of the kit or zod stays an import in the bundle, which the
                  // evaluator's context can't load.
                  if (args.kind === 'dynamic-import') {
                    refused.push(
                      `${formatImporter(args.importer)} imports ${args.path} dynamically, which the evaluator can't load`,
                    );
                  }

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
                  return { path: pickSourceFile(resolved, sourcePaths) };
                }

                refused.push(
                  `${formatImporter(args.importer)} imports ${args.path}, which is outside the deployment's files`,
                );

                return { path: args.path, external: true };
              });
            },
          },
        ],
      } satisfies BuildConfig & { macros: false };

      const built = await Bun.build(config);

      const [output] = built.outputs;

      if (!built.success || output === undefined) {
        return { ok: false, failure: built.logs.map(formatBuildLog) };
      }

      if (refused.length > 0) {
        return { ok: false, failure: refused };
      }

      const bundle = await output.arrayBuffer();

      return { ok: true, value: new Uint8Array(bundle) };
    },
  };
}

// A hashbang makes Bun write a bundle for its own runtime, wrapped in a function the evaluator never
// calls, so the bundler turns it into a comment, which keeps the line numbers.
function toCommentedHashbang(bytes: Uint8Array): Uint8Array {
  const text = new TextDecoder().decode(bytes);

  return text.startsWith('#!') ? new TextEncoder().encode(`//${text.slice(2)}`) : bytes;
}

function formatImporter(importer: string): string {
  return isInSource(importer) ? path.relative(sourceRoot, importer) : importer;
}

function isInSource(file: string): boolean {
  return file.startsWith(`${sourceRoot}/`);
}

// Bun infers no extension or index file among in-memory files, so the bundler tries Bun's
// extensions, in Bun's order, on the path and then on its index file.
const resolveExtensions = ['.tsx', '.ts', '.jsx', '.js', '.mjs', '.cjs', '.mts', '.cts', '.json'];

function pickSourceFile(resolved: string, sourcePaths: ReadonlySet<string>): string {
  const candidates = [
    resolved,
    ...resolveExtensions.map((extension) => `${resolved}${extension}`),
    ...resolveExtensions.map((extension) => `${resolved}/index${extension}`),
  ];

  return candidates.find((candidate) => sourcePaths.has(candidate)) ?? resolved;
}

function formatBuildLog(log: BuildMessage | ResolveMessage): string {
  return log.position === null
    ? log.message
    : `${formatImporter(log.position.file)}:${log.position.line}: ${log.message}`;
}
