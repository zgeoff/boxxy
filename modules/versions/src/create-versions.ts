import { contentHash } from '@boxxy/content-hash';
import type {
  Evaluator,
  EvaluatorHost,
  EvaluatorProcess,
  EvaluatorReply,
  FlowFault,
  Installed,
  ItemEvaluation,
  PutFault,
  Result,
  Routed,
  RunPlace,
  SavedVersion,
  Version,
  Versions,
} from '@boxxy/engine';
import { buildVersion, describeThrown } from '@boxxy/engine';
import { collectRecipeRefusals } from '@boxxy/kit';
import type { Filing, RecipeJudge } from '@boxxy/kit';
import type { Bundler } from '@boxxy/model';
import invariant from 'tiny-invariant';
import { match } from 'ts-pattern';
import { collectVersionFiles } from './collect-version-files.ts';

export interface VersionsDependencies {
  readonly bundler: Bundler;
  readonly host: EvaluatorHost;
  readonly installed: Installed;

  // the server install's plug-ins, which judge each recipe their workers, functions and processes
  // run once the check passes
  readonly judges: readonly RecipeJudge[];

  // true once the server install says its sandbox denies each evaluator the network and the host's
  // files; until then a put refuses every draft, which is code nobody reviewed
  readonly acceptsDrafts: boolean;

  // Saves the version and marks it live in one transaction, and rejects when the save fails. A put
  // of a commit calls it before the version becomes live, and a put that fails to save fails.
  readonly writeLive: (version: SavedVersion) => Promise<void>;
}

export interface Reloaded {
  // the saved live version, loaded; null when none was saved or it did not load
  readonly live: Version | null;

  // each version that did not load, with a one-line reason
  readonly failures: readonly { readonly hash: string; readonly reason: string }[];
}

export interface ReloadInput {
  readonly saved: readonly SavedVersion[];

  // the hash of the saved version that was live; null when none was
  readonly liveHash: string | null;
}

export interface VersionsReload {
  // Loads each saved version under its saved hash and recipe files, checked as a put checks it but
  // against no live contracts, since an older version loads beside a newer one. Makes the saved live
  // version the one the next put compares against. Run it before the first request.
  readonly reload: (input: ReloadInput) => Promise<Reloaded>;
}

interface StoredVersion {
  readonly version: Version;
  readonly evaluator: EvaluatorProcess;
}

// Keeps each version in memory with its evaluator. A commit that passes is saved, and then becomes
// the live version. A draft that passes is kept beside it, is never saved, and never goes live.
export function createVersions(
  dependencies: VersionsDependencies,
): Versions & Evaluator & VersionsReload {
  const stored = new Map<string, StoredVersion>();

  let live: Version | null = null;

  const getStored = (hash: string): StoredVersion => {
    const entry = stored.get(hash);

    invariant(entry !== undefined, `no stored version ${hash}`);

    return entry;
  };

  // A commit is checked against the live version, so each put waits for the one before it to make
  // its version live or fail.
  let putQueue: Promise<void> = Promise.resolve();

  const putInTurn: Versions['put'] = async (source) => {
    const previous = putQueue;
    const turn = Promise.withResolvers<void>();

    putQueue = turn.promise;

    await previous;

    try {
      return await putVersion(source);
    } finally {
      turn.resolve();
    }
  };

  const putVersion: Versions['put'] = async (source) => {
    if (source.commit === null && !dependencies.acceptsDrafts) {
      return { ok: false, failure: [{ kind: 'drafts-unavailable' }] };
    }

    const built = await buildVersion(source.files, dependencies.bundler);

    if (!built.ok) {
      return { ok: false, failure: [{ kind: 'build-failed', messages: built.failure }] };
    }

    const evaluator = dependencies.host.start({
      bundle: built.value.bundle,
      installed: dependencies.installed,
    });

    const reply = await evaluator.request({
      kind: 'check',
      live: live?.manifest.contracts ?? null,
    });

    const checked = pickChecked(reply);

    if (!checked.ok) {
      evaluator.stop();

      return checked;
    }

    const refusals = collectRecipeRefusals(checked.value.manifest.recipes, dependencies.judges);

    if (refusals.length > 0) {
      evaluator.stop();

      return { ok: false, failure: refusals };
    }

    const files = collectVersionFiles(checked.value.deploymentFiles, source.files);

    if (!files.ok) {
      evaluator.stop();

      return files;
    }

    const hash = contentHash({
      bundle: built.value.hash,
      files: [...files.value].toSorted(([left], [right]) => (left < right ? -1 : 1)),
    });

    // The save comes before the version goes in memory, so a failed save leaves the live version
    // where it was.
    if (source.commit !== null) {
      try {
        await dependencies.writeLive({ hash, bundle: built.value.bundle, files: files.value });
      } catch (error) {
        evaluator.stop();
        throw error;
      }
    }

    if (stored.has(hash)) {
      evaluator.stop();
    } else {
      stored.set(hash, {
        version: {
          hash,
          manifest: checked.value.manifest,
          files: files.value,
          deploymentFiles: checked.value.deploymentFiles,
        },
        evaluator,
      });
    }

    const version = getStored(hash).version;

    if (source.commit !== null) {
      live = version;
    }

    return { ok: true, value: version };
  };

  const reloadVersion = async (saved: SavedVersion): Promise<string | null> => {
    const evaluator = dependencies.host.start({
      bundle: saved.bundle,
      installed: dependencies.installed,
    });

    try {
      const reply = await evaluator.request({ kind: 'check', live: null });

      const checked = pickChecked(reply);

      if (!checked.ok) {
        evaluator.stop();

        return JSON.stringify(checked.failure);
      }

      const refusals = collectRecipeRefusals(checked.value.manifest.recipes, dependencies.judges);

      if (refusals.length > 0) {
        evaluator.stop();

        return JSON.stringify(refusals);
      }

      stored.set(saved.hash, {
        version: {
          hash: saved.hash,
          manifest: checked.value.manifest,
          files: saved.files,
          deploymentFiles: checked.value.deploymentFiles,
        },
        evaluator,
      });

      return null;
    } catch (error) {
      evaluator.stop();

      return JSON.stringify(describeThrown(error));
    }
  };

  const reload: VersionsReload['reload'] = async (input) => {
    const failures: { hash: string; reason: string }[] = [];

    for (const saved of input.saved) {
      const reason = await reloadVersion(saved);

      if (reason !== null) {
        failures.push({ hash: saved.hash, reason });
      }
    }

    live = input.liveHash === null ? null : (stored.get(input.liveHash)?.version ?? null);

    return { live, failures };
  };

  return {
    put: putInTurn,

    reload,

    find: (hash) => stored.get(hash)?.version ?? null,

    evaluate: async (request) => {
      const reply = await getStored(request.version).evaluator.request({
        kind: 'evaluate',
        request,
      });

      return toEvaluation(reply);
    },

    parse: async (request) => {
      const reply = await getStored(request.version).evaluator.request({ kind: 'parse', request });

      return toParsed(reply);
    },

    route: async (request) => {
      const reply = await getStored(request.version).evaluator.request({ kind: 'route', request });

      return toRouted(reply);
    },

    fire: async (request) => {
      const reply = await getStored(request.version).evaluator.request({ kind: 'fire', request });

      return toFired(reply);
    },

    order: async (request) => {
      const reply = await getStored(request.version).evaluator.request({ kind: 'order', request });

      return toOrdered(reply);
    },
  };
}

type Checked = Extract<EvaluatorReply, { kind: 'checked' }>;

function pickChecked(reply: EvaluatorReply): Result<Checked, readonly PutFault[]> {
  return match(reply)
    .returnType<Result<Checked, readonly PutFault[]>>()
    .with({ kind: 'checked' }, (checked) => ({ ok: true, value: checked }))
    .with({ kind: 'refused' }, (refused) => ({ ok: false, failure: refused.faults }))
    .with({ kind: 'load-failed' }, (failed) => ({
      ok: false,
      failure: [{ kind: 'build-failed', messages: [failed.message] }],
    }))
    .with({ kind: 'timed-out' }, (timedOut) => ({
      ok: false,
      failure: [
        {
          kind: 'build-failed',
          messages: [`the deployment passed the ${timedOut.limitMs} ms limit on a load`],
        },
      ],
    }))
    .with(
      { kind: 'evaluated' },
      { kind: 'parsed' },
      { kind: 'routed' },
      { kind: 'ordered' },
      { kind: 'fired' },
      (other) => failOnReply('a check', other.kind),
    )
    .exhaustive();
}

// The evaluator answers each request with its own kinds, so any other kind is a bug.
function failOnReply(request: string, kind: string): never {
  throw new Error(`${request} answered ${kind}`);
}

// A killed evaluation and a version that no longer loads each come back as a held evaluation, as a
// fault does. Dispatch decides whether to write it.
function toEvaluation(reply: EvaluatorReply): ItemEvaluation {
  return match(reply)
    .returnType<ItemEvaluation>()
    .with({ kind: 'evaluated' }, (evaluated) => evaluated.evaluation)
    .with({ kind: 'timed-out' }, (timedOut) =>
      buildHeld({ kind: 'timed-out', limitMs: timedOut.limitMs, request: 'evaluate' }),
    )
    .with({ kind: 'load-failed' }, (failed) =>
      buildHeld({ kind: 'evaluator-lost', message: failed.message }),
    )
    .with(
      { kind: 'checked' },
      { kind: 'refused' },
      { kind: 'parsed' },
      { kind: 'routed' },
      { kind: 'ordered' },
      { kind: 'fired' },
      (other) => failOnReply('an evaluation', other.kind),
    )
    .exhaustive();
}

function buildHeld(fault: FlowFault): ItemEvaluation {
  return {
    intents: [],
    verdict: { kind: 'hold', reason: 'flow fault', key: null },
    reads: [],
    awaits: [],
    faults: [fault],
    itemFields: null,
  };
}

function toParsed(reply: EvaluatorReply): Result<unknown, readonly string[]> {
  return match(reply)
    .returnType<Result<unknown, readonly string[]>>()
    .with({ kind: 'parsed' }, (parsed) => parsed.result)
    .with({ kind: 'timed-out' }, (timedOut) => ({
      ok: false,
      failure: [`the parse passed the ${timedOut.limitMs} ms limit`],
    }))
    .with({ kind: 'load-failed' }, (failed) => ({ ok: false, failure: [failed.message] }))
    .with(
      { kind: 'checked' },
      { kind: 'refused' },
      { kind: 'evaluated' },
      { kind: 'routed' },
      { kind: 'ordered' },
      { kind: 'fired' },
      (other) => failOnReply('a parse', other.kind),
    )
    .exhaustive();
}

// A killed route or order, and a version that no longer loads, fault as an evaluation does.
function toRouted(reply: EvaluatorReply): Result<Routed, FlowFault> {
  return match(reply)
    .returnType<Result<Routed, FlowFault>>()
    .with({ kind: 'routed' }, (routed) => routed.result)
    .with({ kind: 'timed-out' }, (timedOut) => ({
      ok: false,
      failure: { kind: 'timed-out', limitMs: timedOut.limitMs, request: 'route' },
    }))
    .with({ kind: 'load-failed' }, (failed) => ({
      ok: false,
      failure: { kind: 'evaluator-lost', message: failed.message },
    }))
    .with(
      { kind: 'checked' },
      { kind: 'refused' },
      { kind: 'evaluated' },
      { kind: 'parsed' },
      { kind: 'ordered' },
      { kind: 'fired' },
      (other) => failOnReply('a route', other.kind),
    )
    .exhaustive();
}

function toFired(reply: EvaluatorReply): Result<readonly Filing[], FlowFault> {
  return match(reply)
    .returnType<Result<readonly Filing[], FlowFault>>()
    .with({ kind: 'fired' }, (fired) => fired.result)
    .with({ kind: 'timed-out' }, (timedOut) => ({
      ok: false,
      failure: { kind: 'timed-out', limitMs: timedOut.limitMs, request: 'fire' },
    }))
    .with({ kind: 'load-failed' }, (failed) => ({
      ok: false,
      failure: { kind: 'evaluator-lost', message: failed.message },
    }))
    .with(
      { kind: 'checked' },
      { kind: 'refused' },
      { kind: 'evaluated' },
      { kind: 'parsed' },
      { kind: 'routed' },
      { kind: 'ordered' },
      (other) => failOnReply('a fire', other.kind),
    )
    .exhaustive();
}

function toOrdered(reply: EvaluatorReply): Result<readonly RunPlace[], FlowFault> {
  return match(reply)
    .returnType<Result<readonly RunPlace[], FlowFault>>()
    .with({ kind: 'ordered' }, (ordered) => ordered.result)
    .with({ kind: 'timed-out' }, (timedOut) => ({
      ok: false,
      failure: { kind: 'timed-out', limitMs: timedOut.limitMs, request: 'order' },
    }))
    .with({ kind: 'load-failed' }, (failed) => ({
      ok: false,
      failure: { kind: 'evaluator-lost', message: failed.message },
    }))
    .with(
      { kind: 'checked' },
      { kind: 'refused' },
      { kind: 'evaluated' },
      { kind: 'parsed' },
      { kind: 'routed' },
      { kind: 'fired' },
      (other) => failOnReply('an order', other.kind),
    )
    .exhaustive();
}
