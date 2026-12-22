import { once } from 'node:events';
import type { Options } from '@anthropic-ai/claude-agent-sdk';
import invariant from 'tiny-invariant';
import type { QueryMessage, RunQuery } from '../server/types.ts';

export interface QueryScript {
  readonly messages: readonly QueryMessage[];

  // After the messages, the run waits until its abort controller fires, then throws, as the SDK
  // does for an aborted query.
  readonly holdsUntilAbort?: boolean;

  // after the messages, the run throws with this message, as the SDK does when its process exits
  readonly throwsAfter?: string;

  // true: after the messages, the run throws a value with no string form
  readonly throwsNoStringForm?: boolean;
}

// A stand-in for the SDK's `query()`: each call runs the next script and records its prompt and
// options.
export function buildStubQuery(scripts: readonly QueryScript[]) {
  const queue = [...scripts];
  const calls: { readonly prompt: string; readonly options: Options }[] = [];

  const runQuery: RunQuery = (params) => {
    calls.push(params);

    const script = queue.shift();

    invariant(script, 'the stub query has no script left');

    return runScript(script, params.options.abortController);
  };

  return { runQuery, calls };
}

async function* runScript(
  script: QueryScript,
  controller: AbortController | undefined,
): AsyncGenerator<QueryMessage> {
  yield* script.messages;

  if (script.holdsUntilAbort === true) {
    invariant(controller, 'a held query needs an abort controller');

    if (!controller.signal.aborted) {
      await once(controller.signal, 'abort');
    }

    throw new Error('Claude Code process aborted by user');
  }

  if (script.throwsAfter !== undefined) {
    throw new Error(script.throwsAfter);
  }

  if (script.throwsNoStringForm === true) {
    throw Object.create(null);
  }
}
