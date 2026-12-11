import { buildCLISnapshot } from '@zgeoff/orpc-cli';
import { buildCLIConfig } from './build-cli-config.ts';

// The CLI as `cli.json` holds it: each command's words and usage, and a generated command's flags
// and output schema.
export function buildBoxxyCLISnapshot(): string {
  return buildCLISnapshot(
    buildCLIConfig({
      runBuild: rejectRun,
      runCheck: rejectRun,
      readFiles: rejectRun,
      keepTryLines: () => {
        throw new Error('the CLI snapshot runs no command');
      },
    }),
  );
}

// The snapshot holds each command's shape and runs none, so the local work is never called.
function rejectRun(): Promise<never> {
  return Promise.reject(new Error('the CLI snapshot runs no command'));
}
