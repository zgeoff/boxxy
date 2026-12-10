import type { FactSink, SinkAnswer } from '@boxxy/model';

export interface ScriptedSink extends FactSink {
  // the sequences of each batch it was sent, in order
  readonly batches: readonly (readonly number[])[];
}

// A sink that answers each batch with the script's next answer, then `stored` once the script runs
// out, and records each batch.
export function createScriptedSink(name: string, answers: readonly SinkAnswer[]): ScriptedSink {
  const queue = [...answers];
  const batches: (readonly number[])[] = [];

  return {
    name,
    batches,
    send: (facts) => {
      batches.push(facts.map((fact) => fact.sequence));

      return Promise.resolve(queue.shift() ?? { kind: 'stored' });
    },
  };
}
