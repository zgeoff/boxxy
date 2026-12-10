import { procedures } from '@boxxy/contract';
import type { ProcedureName } from '@boxxy/contract';
import { ORPCError } from '@orpc/server';
import type { AnyORPCError } from '@orpc/server';
import invariant from 'tiny-invariant';
import type { Answer, Call, CallContext, CallTarget, Client, Middleware } from '../types.ts';
import { pickCallTarget } from './pick-call-target.ts';

export interface CallRun<Output> {
  readonly name: ProcedureName;

  // already parsed by the contract
  readonly input: unknown;
  readonly context: CallContext;
  readonly middleware: readonly Middleware[];

  // a client whose calls carry the context given
  readonly makeClient: (context: CallContext) => Client;

  // The procedure's own work, as the caller a middleware named. It throws a declared error as the
  // contract's error.
  readonly answer: (caller: string) => Promise<Output>;
}

// `refused`: the chain refused the call, and the procedure never ran.
export type CallEnd<Output> =
  | { readonly kind: 'ok'; readonly value: Output }
  | { readonly kind: 'error'; readonly error: AnyORPCError }
  | {
      readonly kind: 'refused';
      readonly reason: string;
      readonly caller: string | null;
      readonly target: CallTarget;
    };

// a call made through a client deeper than this is refused, so a middleware can't loop
const maxCallDepth = 4;

// Runs the call through the middleware, in order, and the procedure at the end of the chain. The
// procedure runs at most once, and only for a call that a middleware named a caller for.
export async function runCall<Output>(run: CallRun<Output>): Promise<CallEnd<Output>> {
  const target = pickCallTarget(run.input);

  if (run.context.depth > maxCallDepth) {
    return { kind: 'refused', reason: 'too deep', caller: run.context.caller, target };
  }

  const call = buildCall(run, target);

  // what the procedure gave, read once the chain answers
  const ended: { output?: { readonly value: Output }; declared?: AnyORPCError } = {};
  let procedureAnswer: Promise<Answer> | null = null;

  const answerProcedure = async (): Promise<Answer> => {
    if (call.caller === undefined) {
      return { kind: 'refused', reason: 'no caller' };
    }

    try {
      const value = await run.answer(call.caller);

      ended.output = { value };

      return { kind: 'ok', value };
    } catch (error) {
      if (!(error instanceof ORPCError)) {
        throw error;
      }

      ended.declared = error;

      return { kind: 'error', code: String(error.code), message: error.message };
    }
  };

  const runFrom = async (index: number): Promise<Answer> => {
    const middleware = run.middleware[index];

    if (middleware === undefined) {
      procedureAnswer ??= answerProcedure();

      return procedureAnswer;
    }

    let nextAnswer: Promise<Answer> | null = null;
    let hasAnswered = false;

    const next = (): Promise<Answer> => {
      if (nextAnswer === null && hasAnswered) {
        return Promise.resolve({ kind: 'refused', reason: 'next() after the middleware answered' });
      }

      nextAnswer ??= runFrom(index + 1);

      return nextAnswer;
    };

    const answer = await middleware(call, next).finally(() => {
      hasAnswered = true;
    });

    // Once `next()` ran, the call's answer is the one it gave, whatever the middleware returns.
    if (nextAnswer !== null) {
      return nextAnswer;
    }

    if (answer.kind !== 'refused') {
      throw new Error(`a middleware answered ${run.name} with ${answer.kind} before next()`);
    }

    return answer;
  };

  const answer = await runFrom(0);

  if (answer.kind === 'refused') {
    return { kind: 'refused', reason: answer.reason, caller: call.caller ?? null, target };
  }

  if (ended.declared !== undefined) {
    return { kind: 'error', error: ended.declared };
  }

  // The chain ends at the procedure, so an answer that is neither refused nor an error is its own.
  invariant(ended.output !== undefined, `the chain answered ${run.name} without running it`);

  return { kind: 'ok', value: ended.output.value };
}

function buildCall<Output>(run: CallRun<Output>, target: CallTarget): Call {
  const depth = run.context.depth + 1;

  const call: Call = {
    name: run.name,
    effect: procedures[run.name].effect,
    target,
    input: run.input,
    request: run.context.request,
    ...(run.context.caller === null ? {} : { caller: run.context.caller }),
    get boxxy() {
      return run.makeClient({ request: run.context.request, caller: call.caller ?? null, depth });
    },
    as: (caller) => run.makeClient({ request: run.context.request, caller, depth }),
  };

  return call;
}
