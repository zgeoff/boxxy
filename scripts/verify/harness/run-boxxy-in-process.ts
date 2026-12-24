import { readCLIVersion } from '../../../apps/cli/src/read-cli-version.ts';
import { startCLI } from '../../../apps/cli/src/start-cli.ts';
import { ownerToken, repoRoot } from './constants.ts';
import type { CommandResult } from './run-boxxy.ts';

// Runs the CLI's main function in this process, as the owner of the server at the URL. A CLI
// process takes about 0.3 s to start on an idle host, and several times that on a loaded one.
export async function runBoxxyInProcess(
  url: string,
  words: readonly string[],
): Promise<CommandResult> {
  const printed = { stdout: '', stderr: '' };

  const exitCode = await startCLI({
    argv: words,
    version: await readCLIVersion(),
    root: repoRoot,
    serverURL: url,
    serverToken: ownerToken,
    fetch,
    io: {
      writeStdout: (text) => {
        printed.stdout += text;
      },
      writeStderr: (text) => {
        printed.stderr += text;
      },
      readTextFile: (file) => Bun.file(file).text(),
    },
    createInterruptSignal: () => new AbortController().signal,
  });

  return { exitCode, ...printed };
}
