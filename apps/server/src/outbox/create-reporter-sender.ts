import { writeReporterDeliveries } from '@boxxy/dispatch';
import type { BindableFact, DeliveryBinding, DispatchStore, ReporterSent } from '@boxxy/dispatch';
import { describeThrown } from '@boxxy/engine';
import type { ReporterPort } from '@boxxy/kit/server';

export interface ReporterSenderDependencies {
  readonly store: DispatchStore;
  readonly reporters: readonly ReporterPort[];

  // The flow's bindings of the fact to the reporter, in the version the item runs on. It throws when
  // it can't read them, which holds the reporter's cursor before the fact.
  readonly readBindings: (
    fact: BindableFact,
    reporter: string,
  ) => Promise<readonly DeliveryBinding[]>;

  // the most facts one call reads
  readonly batchSize: number;
}

// `failed`: the bindings couldn't be read, so the reporter's cursor stays before the fact
export type ReporterPassed = ReporterSent | { readonly kind: 'failed'; readonly reason: string };

export interface ReporterSender {
  // Offers each reporter that hasn't refused the facts after its cursor, and returns each reporter's
  // answer by name. A reporter that refused is sent nothing more until the server starts again.
  readonly runPass: () => Promise<ReadonlyMap<string, ReporterPassed>>;
}

// The outbox keeps no memory of a refusal, so the sender holds each refused reporter itself.
export function createReporterSender(dependencies: ReporterSenderDependencies): ReporterSender {
  const refused = new Set<string>();

  const runReporter = async (reporter: ReporterPort): Promise<ReporterPassed> => {
    try {
      return await writeReporterDeliveries({
        store: dependencies.store,
        reporter,
        readBindings: (fact) => dependencies.readBindings(fact, reporter.reporter.name),
        batchSize: dependencies.batchSize,
      });
    } catch (error) {
      return { kind: 'failed', reason: describeThrown(error) };
    }
  };

  return {
    runPass: async () => {
      const sent = new Map<string, ReporterPassed>();

      for (const reporter of dependencies.reporters) {
        const name = reporter.reporter.name;

        if (refused.has(name)) {
          continue;
        }

        const answer = await runReporter(reporter);

        if (answer.kind === 'stopped') {
          refused.add(name);
        }

        sent.set(name, answer);
      }

      return sent;
    },
  };
}
