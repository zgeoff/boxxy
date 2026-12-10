import { declaredErrors } from '@boxxy/contract';
import { buildVersion } from '@boxxy/engine';
import type { Bundler } from '@boxxy/model';
import type { CommandResult } from '@zgeoff/orpc-cli';
import type { SourceFiles } from '../types.ts';

// `boxxy build`: the build's own hash, or `build_failed`, whose `next` runs the check that lists
// every fault.
export async function runLocalBuild(files: SourceFiles, bundler: Bundler): Promise<CommandResult> {
  const built = await buildVersion(files, bundler);

  if (!built.ok) {
    const error = declaredErrors.build_failed;

    return {
      kind: 'refused',
      code: 'build_failed',
      message: error.message,
      data: error.data.parse({}),
    };
  }

  return { kind: 'ok', output: { version: built.value.hash }, human: built.value.hash };
}
