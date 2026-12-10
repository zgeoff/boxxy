import type { EvaluatorHost, EvaluatorProcess } from '@boxxy/engine';

export interface TrackedHost {
  readonly host: EvaluatorHost;

  // stops every evaluator the host started that is still going
  readonly stopAll: () => void;
}

// Keeps each evaluator only until it stops, so a put the versions refuse leaves no bundle behind.
export function createTrackedHost(host: EvaluatorHost): TrackedHost {
  const going = new Set<EvaluatorProcess>();

  return {
    host: {
      start: (load) => {
        const evaluator = host.start(load);

        const tracked: EvaluatorProcess = {
          request: evaluator.request,
          stop: () => {
            going.delete(tracked);
            evaluator.stop();
          },
        };

        going.add(tracked);

        return tracked;
      },
    },
    stopAll: () => {
      for (const evaluator of going) {
        evaluator.stop();
      }
    },
  };
}
