import { buildVersion } from '@boxxy/engine';
import type { EvaluatorReply, PutFault } from '@boxxy/engine';
import type { Bundler } from '@boxxy/model';
import { makeRequestAnswerer, resolveDeclaredInstalled } from '@boxxy/versions';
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

  const installed = await resolveDeclaredInstalled(built.value.bundle);

  const answer = makeRequestAnswerer({
    load: { bundle: built.value.bundle, installed },
    drain: () =>
      new Promise<void>((resolve) => {
        setImmediate(resolve);
      }),
  });

  const reply = await answer({ kind: 'check', live: null });

  return { version: built.value.hash, ...collectCheckReport(reply) };
}

function collectCheckReport(reply: EvaluatorReply): Omit<CheckReport, 'version'> {
  return match(reply)
    .returnType<Omit<CheckReport, 'version'>>()
    .with({ kind: 'checked' }, (checked) => ({
      faults: [],
      bindings: checked.manifest.reporters,
    }))
    .with({ kind: 'refused' }, (refused) => ({ faults: refused.faults, bindings: [] }))
    .with({ kind: 'load-failed' }, (failed) => ({
      faults: [{ kind: 'build-failed', messages: [failed.message] }],
      bindings: [],
    }))
    .with({ kind: 'timed-out' }, { kind: 'evaluated' }, { kind: 'parsed' }, (other) => {
      throw new Error(`a check answered ${other.kind}`);
    })
    .exhaustive();
}
