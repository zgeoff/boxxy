import { fileSourced } from '@boxxy/dispatch';
import type { DispatchStore, Sourced } from '@boxxy/dispatch';
import type { Evaluator } from '@boxxy/engine';
import type { Delivered } from '@boxxy/kit/server';
import type { Clock } from '@zgeoff/std';
import type { LiveVersion } from '../versions/create-live-version.ts';
import { pickDelivered } from './pick-delivered.ts';

export interface DelivererDependencies {
  readonly store: DispatchStore;
  readonly evaluator: Pick<Evaluator, 'fire' | 'route'>;
  readonly live: LiveVersion;
  readonly clock: Clock;
  readonly log: (line: string) => void;
}

export interface Deliverer {
  // never rejects; the answer says whether the same payload can pass later
  readonly deliver: (event: string, payload: unknown) => Promise<Delivered>;

  // From now on each delivery answers `retry`. Resolves once each delivery taken before has
  // answered.
  readonly close: () => Promise<void>;
}

// Runs the live version's sources on the events that the plug-ins' feeds send, one delivery at a
// time, so a source sees every item that an earlier delivery filed. Keeps no event.
export function createDeliverer(dependencies: DelivererDependencies): Deliverer {
  let inHand: Promise<unknown> = Promise.resolve();
  let isClosed = false;

  return {
    deliver: (event, payload) => {
      if (isClosed) {
        return Promise.resolve({ kind: 'retry', reason: 'the server is stopping' });
      }

      const turn = runInTurn(inHand, dependencies, event, payload);

      inHand = turn;

      return turn;
    },

    close: async () => {
      isClosed = true;

      await inHand;
    },
  };
}

// `previous` never rejects, because each delivery answers instead.
async function runInTurn(
  previous: Promise<unknown>,
  dependencies: DelivererDependencies,
  event: string,
  payload: unknown,
): Promise<Delivered> {
  await previous;

  return runDelivery(dependencies, event, payload);
}

// An unexpected failure, such as the store's, answers `retry`: the deployment's code did nothing
// wrong that a resend can't pass.
async function runDelivery(
  dependencies: DelivererDependencies,
  event: string,
  payload: unknown,
): Promise<Delivered> {
  try {
    if (!isCloneable(payload)) {
      const reason = 'the payload holds a value that cannot be sent to the evaluator';

      dependencies.log(`event ${event}: ${reason}`);

      return { kind: 'refused', reason };
    }

    const version = dependencies.live.find();

    if (version === null) {
      return { kind: 'retry', reason: 'the server has no live version yet' };
    }

    const now = dependencies.clock.now();

    const at = new Date(now).toISOString();

    const results: Sourced[] = [];

    for (const source of version.manifest.sources) {
      if (source.event !== event) {
        continue;
      }

      const run = { event, source: source.name, version: version.hash, payload, at, now };

      const sourced = await runSource(dependencies, run);

      results.push(sourced);
    }

    return pickDelivered(results);
  } catch (error) {
    const reason = `the delivery failed: ${describe(error)}`;

    dependencies.log(`event ${event}: ${reason}`);

    return { kind: 'retry', reason };
  }
}

// The evaluator's channel clones each payload, and a payload it cannot clone fails every send.
function isCloneable(payload: unknown): boolean {
  try {
    structuredClone(payload);

    return true;
  } catch {
    return false;
  }
}

interface SourceRun {
  readonly event: string;
  readonly source: string;

  // the hash of the version the delivery took, for every source and every route of it
  readonly version: string;
  readonly payload: unknown;
  readonly at: string;
  readonly now: number;
}

// The source reads its open items again, so it sees what the delivery's earlier sources filed.
async function runSource(dependencies: DelivererDependencies, run: SourceRun): Promise<Sourced> {
  try {
    const sourced = await fileSourced({
      store: dependencies.store,
      evaluator: dependencies.evaluator,
      source: run.source,
      version: run.version,
      at: run.at,
      payload: run.payload,
      now: run.now,
    });

    if (sourced.kind !== 'filed') {
      dependencies.log(`event ${run.event}: ${sourced.reason}`);
    }

    return sourced;
  } catch (error) {
    const reason = `the source ${run.source} failed: ${describe(error)}`;

    dependencies.log(`event ${run.event}: ${reason}`);

    return { kind: 'retry', reason };
  }
}

function describe(error: unknown): string {
  return Error.isError(error) ? error.message : String(error);
}
