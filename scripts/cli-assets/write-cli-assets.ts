import { createHash } from 'node:crypto';
import { join } from 'node:path';
import { match } from 'ts-pattern';
import type { FileSystem } from '../ci/file-system.ts';
import { nodeFileSystem } from '../ci/node-file-system.ts';
import { runCheckedCommand } from '../ci/run-checked-command.ts';
import type { RunCommand } from '../ci/run-command.ts';
import { runCommand } from '../ci/run-command.ts';
import { parsePackageManifest } from '../pack/parse-package-manifest.ts';
import { collectBinaryFaults } from './collect-binary-faults.ts';
import { cliAssetNames, cliPackage } from './constants.ts';
import { createPluginTarball } from './create-plugin-tarball.ts';
import { formatChecksums } from './format-checksums.ts';

export interface CLIAssetsOptions {
  readonly cwd: string;

  readonly env: Readonly<Record<string, string | undefined>>;

  // an empty folder that the assets are built in, and that holds nothing else afterwards
  readonly outDir: string;

  readonly fileSystem: Pick<FileSystem, 'readText' | 'readBytes' | 'writeText'>;

  readonly runCommand: RunCommand;

  readonly writeOutput: (text: string) => void;

  readonly writeError: (text: string) => void;

  // Receives the SHA-256 of SHA256SUMS, which the shared release-assets workflow checks.
  readonly writeSumsSHA256: (sha256: string) => Promise<void>;
}

// Builds the CLI binary, the hook plug-in archive and their SHA256SUMS from the checked-out commit,
// and checks that the binary runs. The job that runs this holds no credential; the shared
// release-assets workflow attaches the files to the CLI's GitHub release.
export async function writeCLIAssets(options: CLIAssetsOptions): Promise<number> {
  if (options.outDir === '') {
    options.writeError('::error::CLI_ASSETS names no folder for the assets\n');

    return 1;
  }

  const packageFolder = join(options.cwd, cliPackage.path);

  const manifestText = await options.fileSystem.readText(join(packageFolder, 'package.json'));

  const version = match(parsePackageManifest(manifestText, cliPackage.path))
    .with({ kind: 'public' }, (manifest) => manifest.version)
    .with({ kind: 'private' }, () => null)
    .with({ kind: 'invalid' }, () => null)
    .exhaustive();

  if (version === null) {
    options.writeError(
      `::error::${cliPackage.path}/package.json names no public package and version\n`,
    );

    return 1;
  }

  const assets = await writeAssets(packageFolder, options);
  const faults = await runBinaryChecks(version, assets.binaryPath, options);

  if (faults.length > 0) {
    for (const fault of faults) {
      options.writeError(`::error::${fault}\n`);
    }

    return 1;
  }

  const sumsBytes = await options.fileSystem.readBytes(assets.checksumsPath);

  await options.writeSumsSHA256(createHash('sha256').update(sumsBytes).digest('hex'));

  options.writeOutput(
    `built and checked ${cliAssetNames.binary}, ${cliAssetNames.plugin} and ${cliAssetNames.checksums} for ${version}\n`,
  );

  return 0;
}

interface WrittenAssets {
  readonly binaryPath: string;

  readonly checksumsPath: string;
}

async function writeAssets(
  packageFolder: string,
  options: CLIAssetsOptions,
): Promise<WrittenAssets> {
  const env = buildToolEnv(options.env);
  const binaryPath = join(options.outDir, cliAssetNames.binary);

  await runCheckedCommand(
    options.runCommand,
    [
      'bun',
      'build',
      '--compile',
      `--target=${cliPackage.compileTarget}`,
      cliPackage.entry,
      '--outfile',
      binaryPath,
    ],
    { cwd: packageFolder, env },
  );

  const pluginPath = await createPluginTarball({
    runCommand: options.runCommand,
    packageFolder,
    outDir: options.outDir,
    env,
  });

  const files = [
    { name: cliAssetNames.binary, path: binaryPath },
    { name: cliAssetNames.plugin, path: pluginPath },
  ];

  const checksums = await Promise.all(
    files.map(async (file) => {
      const bytes = await options.fileSystem.readBytes(file.path);

      return { name: file.name, sha256: createHash('sha256').update(bytes).digest('hex') };
    }),
  );

  const checksumsPath = join(options.outDir, cliAssetNames.checksums);

  await options.fileSystem.writeText(checksumsPath, formatChecksums(checksums));

  return { binaryPath, checksumsPath };
}

// The compile and the binary get only PATH and HOME, so no BOXXY_URL reaches the checks.
function buildToolEnv(env: CLIAssetsOptions['env']): Record<string, string | undefined> {
  return { PATH: env['PATH'], HOME: env['HOME'] };
}

async function runBinaryChecks(
  version: string,
  binaryPath: string,
  options: CLIAssetsOptions,
): Promise<string[]> {
  const binaryOptions = { cwd: options.outDir, env: buildToolEnv(options.env) };

  const versionRun = await options.runCommand([binaryPath, '--version'], binaryOptions);
  const helpRun = await options.runCommand([binaryPath, '--help'], binaryOptions);

  const hookRun = await options.runCommand([binaryPath, 'hook', 'session-start'], {
    ...binaryOptions,
    stdin: '{}',
  });

  const checksumRun = await options.runCommand(
    ['sha256sum', '-c', cliAssetNames.checksums],
    binaryOptions,
  );

  return collectBinaryFaults({ version, versionRun, helpRun, hookRun, checksumRun });
}

if (import.meta.main) {
  const outputPath = process.env['GITHUB_OUTPUT'] ?? '';

  process.exitCode = await writeCLIAssets({
    cwd: process.cwd(),
    env: process.env,
    outDir: process.env['CLI_ASSETS'] ?? '',
    fileSystem: nodeFileSystem,
    runCommand,
    writeOutput: (text) => {
      process.stdout.write(text);
    },
    writeError: (text) => {
      process.stderr.write(text);
    },
    writeSumsSHA256: (sha256) =>
      outputPath === ''
        ? Promise.resolve()
        : nodeFileSystem.appendText(outputPath, `sums-sha256=${sha256}\n`),
  });
}
