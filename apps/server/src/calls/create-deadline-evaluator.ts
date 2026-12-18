import type { Evaluation, Evaluator, FlowFault, Result, Routed } from '@boxxy/engine';

// The evaluator for one filing call. Its queue waits and retries could outlast the server's idle
// timeout and lose the connection, so once the budget runs out each request answers as timed out.
export function createDeadlineEvaluator(
  evaluator: Pick<Evaluator, 'route' | 'evaluate'>,
  budgetMs: number,
): Pick<Evaluator, 'route' | 'evaluate'> {
  const expired = new Promise<void>((resolve) => {
    setTimeout(resolve, budgetMs).unref();
  });

  const routeOnExpiry = async (): Promise<Result<Routed, FlowFault>> => {
    await expired;

    return { ok: false, failure: { kind: 'timed-out', limitMs: budgetMs, request: 'route' } };
  };

  const evaluateOnExpiry = async (): Promise<Evaluation> => {
    await expired;

    return {
      intents: [],
      verdict: { kind: 'hold', reason: 'flow fault', key: null },
      reads: [],
      awaits: [],
      faults: [{ kind: 'timed-out', limitMs: budgetMs, request: 'evaluate' }],
    };
  };

  return {
    route: (request) => Promise.race([evaluator.route(request), routeOnExpiry()]),
    evaluate: (request) => Promise.race([evaluator.evaluate(request), evaluateOnExpiry()]),
  };
}
