import type { Evaluator, FlowFault, ItemEvaluation } from '@boxxy/engine';

export type ScriptedAnswer = 'timed-out' | 'threw' | 'pass-through';

export interface EvaluatorScript {
  readonly route?: readonly ScriptedAnswer[];
  readonly evaluate?: readonly ScriptedAnswer[];
}

type ScriptedRequest = keyof EvaluatorScript;

export interface ScriptedEvaluator extends Pick<Evaluator, 'route' | 'evaluate'> {
  readonly readSendCount: (request: ScriptedRequest) => number;
}

// An evaluator that answers each route and each evaluation with the next answer of its request's
// script, and counts each request it receives. It passes a `pass-through` request, and every request
// past the script, to `evaluator`.
export function createScriptedEvaluator(
  evaluator: Pick<Evaluator, 'route' | 'evaluate'>,
  script: EvaluatorScript,
): ScriptedEvaluator {
  const pending = { route: [...(script.route ?? [])], evaluate: [...(script.evaluate ?? [])] };
  const sends = { route: 0, evaluate: 0 };

  const takeFault = (request: ScriptedRequest): FlowFault | null => {
    sends[request] += 1;

    const answer = pending[request].shift() ?? 'pass-through';

    if (answer === 'pass-through') {
      return null;
    }

    return answer === 'timed-out'
      ? { kind: 'timed-out', limitMs: 100, request }
      : { kind: 'threw', message: `the ${request} broke` };
  };

  return {
    route: (request) => {
      const fault = takeFault('route');

      return fault === null
        ? evaluator.route(request)
        : Promise.resolve({ ok: false, failure: fault });
    },
    evaluate: (request) => {
      const fault = takeFault('evaluate');

      return fault === null ? evaluator.evaluate(request) : Promise.resolve(buildFaulted(fault));
    },
    readSendCount: (request) => sends[request],
  };
}

function buildFaulted(fault: FlowFault): ItemEvaluation {
  return {
    intents: [],
    verdict: { kind: 'hold', reason: 'flow fault', key: null },
    reads: [],
    awaits: [],
    faults: [fault],
    itemFields: null,
  };
}
