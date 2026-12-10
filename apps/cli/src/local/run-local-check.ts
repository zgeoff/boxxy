import { buildVersion } from '@boxxy/engine';
import type { PutFault } from '@boxxy/engine';
import type { Bundler } from '@boxxy/model';
import { checkBundle } from '@boxxy/versions';
import { match } from 'ts-pattern';
import type { SourceFiles } from '../types.ts';

// The output of `boxxy check`, as the contract's `check` procedure gives it.
export interface CheckReport {
  // the build's own hash; null when the build fails
  readonly version: string | null;
  readonly faults: readonly PutFault[];
  readonly bindings: readonly {
    readonly flow: string;
    readonly report: string;
    readonly reporter: string;
  }[];
}

// `boxxy check`: builds the files, loads the bundle in this process, and checks it with no live
// version, treating what the deployment's own plug-ins declare as installed.
export async function runLocalCheck(files: SourceFiles, bundler: Bundler): Promise<CheckReport> {
  const built = await buildVersion(files, bundler);

  if (!built.ok) {
    return {
      version: null,
      faults: [{ kind: 'build-failed', messages: built.failure }],
      bindings: [],
    };
  }

  const checked = await checkBundle(built.value.bundle);

  return match(checked)
    .returnType<CheckReport>()
    .with({ kind: 'load-failed' }, (failed) => ({
      version: built.value.hash,
      faults: [{ kind: 'build-failed', messages: [failed.message] }],
      bindings: [],
    }))
    .with({ kind: 'checked' }, (report) => ({
      version: built.value.hash,
      faults: report.faults,
      bindings: report.bindings,
    }))
    .exhaustive();
}
