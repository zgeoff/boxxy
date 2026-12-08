import { createHash } from 'node:crypto';
import { join } from 'node:path';
import { match } from 'ts-pattern';
import type { FileSystem } from '../ci/file-system.ts';
import { makeLoggedCommandRunner } from '../ci/make-logged-command-runner.ts';
import { nodeFileSystem } from '../ci/node-file-system.ts';
import { runCheckedCommand } from '../ci/run-checked-command.ts';
import type { RunCommand } from '../ci/run-command.ts';
import { runCommand } from '../ci/run-command.ts';
import { collectUnresolvedImports } from './collect-unresolved-imports.ts';
import { collectUnshippedExports } from './collect-unshipped-exports.ts';
import type { PackageManifest } from './parse-package-manifest.ts';
import { parsePackageManifest } from './parse-package-manifest.ts';
import { pickTarball } from './pick-tarball.ts';

export interface PackageTarballsOptions {
  readonly cwd: string;

  readonly env: Readonly<Record<string, string | undefined>>;

  // the folder the tarballs go in, one subfolder per package path
  readonly outDir: string;

  readonly fileSystem: Pick<
    FileSystem,
    'probePath' | 'readDirectory' | 'readText' | 'readBytes' | 'createDirectory'
  >;

  // Runs the tar listing, whose answer the checks read.
  readonly runCommand: RunCommand;

  // Runs the build and the pack, whose output the log shows as each command writes it.
  readonly runLoggedCommand: RunCommand;

  readonly writeOutput: (text: string) => void;

  readonly writeError: (text: string) => void;

  // Receives the `packed` list, the JSON array that the shared npm-publish workflow reads.
  readonly writePacked: (packedText: string) => Promise<void>;
}

// One entry of the list that zgeoff/tools' npm-publish workflow takes: `folder` is the package
// path, and `file` is the tarball's path under the out folder.
interface PackedTarball {
  readonly folder: string;
  readonly name: string;
  readonly version: string;
  readonly file: string;
  readonly sha256: string;
}

type PackResult =
  | { readonly kind: 'packed'; readonly tarball: PackedTarball }
  | { readonly kind: 'skipped' }
  | { readonly kind: 'refused'; readonly faults: readonly string[] };

// bun packs, because it turns catalog: and workspace: versions into exact ones, which npm publish
// ships unchanged. The job that runs this holds no credential, so no package's build script ever
// shares a runner with a token that can publish.
export async function writePackageTarballs(options: PackageTarballsOptions): Promise<number> {
  if (options.outDir === '') {
    options.writeError('::error::TARBALLS names no folder for the tarballs\n');

    return 1;
  }

  const paths = await readWorkspacePackagePaths(options);

  const parses = await Promise.all(
    paths.map(async (path) => {
      const text = await options.fileSystem.readText(join(options.cwd, path, 'package.json'));

      return { path, parse: parsePackageManifest(text, join(options.cwd, path)) };
    }),
  );

  const faults = parses.flatMap((entry) =>
    entry.parse.kind === 'invalid' ? [entry.parse.message] : [],
  );

  if (faults.length > 0) {
    for (const fault of faults) {
      options.writeError(`::error::${fault}\n`);
    }

    return 1;
  }

  const packed: PackedTarball[] = [];

  for (const entry of parses) {
    const result = await match(entry.parse)
      .with({ kind: 'invalid' }, (): Promise<PackResult> => Promise.resolve({ kind: 'skipped' }))
      .with({ kind: 'private' }, (manifest): Promise<PackResult> => {
        options.writeOutput(`skipping ${manifest.name}: private\n`);

        return Promise.resolve({ kind: 'skipped' });
      })
      .with({ kind: 'public' }, (manifest) => writePackageTarball(entry.path, manifest, options))
      .exhaustive();

    if (result.kind === 'refused') {
      for (const fault of result.faults) {
        options.writeError(`::error::${fault}\n`);
      }

      return 1;
    }

    if (result.kind === 'packed') {
      packed.push(result.tarball);
    }
  }

  await options.writePacked(JSON.stringify(packed));

  return 0;
}

const publishedFolders = ['apps', 'modules', 'adapters', 'libs', 'packages'] as const;

async function readWorkspacePackagePaths(options: PackageTarballsOptions): Promise<string[]> {
  const listed = await Promise.all(
    publishedFolders.map(async (parent) => {
      const path = join(options.cwd, parent);

      const isPresent = await options.fileSystem.probePath(path);

      const folders = isPresent ? await options.fileSystem.readDirectory(path) : [];

      return folders.map((folder) => `${parent}/${folder}`);
    }),
  );

  return listed.flat().toSorted();
}

type PublicManifest = Extract<PackageManifest, { readonly kind: 'public' }>;

async function writePackageTarball(
  path: string,
  manifest: PublicManifest,
  options: PackageTarballsOptions,
): Promise<PackResult> {
  const destination = join(options.outDir, path);
  const commandOptions = { cwd: manifest.folder, env: options.env };

  if (manifest.hasBuild) {
    await runCheckedCommand(options.runLoggedCommand, ['bun', 'run', 'build'], commandOptions);
  }

  await options.fileSystem.createDirectory(destination);

  await runCheckedCommand(
    options.runLoggedCommand,
    ['bun', 'pm', 'pack', '--destination', destination],
    commandOptions,
  );

  const files = await options.fileSystem.readDirectory(destination);

  const pick = pickTarball(files, destination);

  if (pick.kind === 'refused') {
    return { kind: 'refused', faults: [pick.message] };
  }

  const tarball = pick.tarball;
  const tarballPath = join(destination, tarball);

  const faults = await readTarballFaults(manifest, tarballPath, options);

  if (faults.length > 0) {
    return { kind: 'refused', faults: faults.map((fault) => `${manifest.name}: ${fault}`) };
  }

  const bytes = await options.fileSystem.readBytes(tarballPath);

  const sha256 = createHash('sha256').update(bytes).digest('hex');

  options.writeOutput(
    `packed ${manifest.name}@${manifest.version}: ${path}/${tarball} ${sha256}\n`,
  );

  return {
    kind: 'packed',
    tarball: {
      folder: path,
      name: manifest.name,
      version: manifest.version,
      file: `${path}/${tarball}`,
      sha256,
    },
  };
}

// A package that names an export its tarball lacks, or ships source that imports a name no
// dependency field lists, would install and then fail on import.
async function readTarballFaults(
  manifest: PublicManifest,
  tarballPath: string,
  options: PackageTarballsOptions,
): Promise<string[]> {
  const listing = await runCheckedCommand(options.runCommand, ['tar', '-tzf', tarballPath], {
    cwd: manifest.folder,
    env: options.env,
  });

  const manifestText = await options.fileSystem.readText(join(manifest.folder, 'package.json'));

  const entries = listing.stdout.split('\n').filter(Boolean);

  const sourcePaths = entries
    .map((tarEntry) => tarEntry.replace(/^package\//u, ''))
    .filter((path) => path.startsWith('src/') && path.endsWith('.ts'));

  const sources = await Promise.all(
    sourcePaths.map(async (path) => ({
      path,
      text: await options.fileSystem.readText(join(manifest.folder, path)),
    })),
  );

  return [
    ...collectUnshippedExports(manifestText, entries),
    ...collectUnresolvedImports(manifestText, sources),
  ];
}

if (import.meta.main) {
  const outputPath = process.env['GITHUB_OUTPUT'] ?? '';

  process.exitCode = await writePackageTarballs({
    cwd: process.cwd(),
    env: process.env,
    outDir: process.env['TARBALLS'] ?? '',
    fileSystem: nodeFileSystem,
    runCommand,
    runLoggedCommand: makeLoggedCommandRunner({ stdout: process.stdout, stderr: process.stderr }),
    writeOutput: (text) => {
      process.stdout.write(text);
    },
    writeError: (text) => {
      process.stderr.write(text);
    },
    writePacked: (packedText) =>
      outputPath === ''
        ? Promise.resolve()
        : nodeFileSystem.appendText(outputPath, `packed=${packedText}\n`),
  });
}
