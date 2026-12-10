import { open } from 'node:fs/promises';
import { definePlugin } from '@boxxy/kit';
import type { Plugin } from '@boxxy/kit';
import type { FunctionBody } from '@boxxy/kit/server';
import type { Fact, FactSink, SinkAnswer, WorkerPort } from '@boxxy/model';

export interface SinkJsonlConfig {
  // the file each fact is appended to, as one JSON line
  readonly path: string;
}

// The shape the server takes from a plug-in's server entry.
export interface SinkJsonlPlugin {
  readonly plugin: Plugin;
  readonly hosts: Readonly<Record<string, WorkerPort>>;
  readonly functions: Readonly<Record<string, FunctionBody>>;
  readonly sinks: readonly FactSink[];
}

const sinkJsonlPlugin = definePlugin({ name: 'sink-jsonl' });

export function sinkJsonl(config: SinkJsonlConfig): SinkJsonlPlugin {
  return {
    plugin: sinkJsonlPlugin,
    hosts: {},
    functions: {},
    sinks: [{ name: 'jsonl-file', send: (facts) => writeFactLines(config.path, facts) }],
  };
}

// One append per batch, flushed before the answer, so `stored` means the lines are on disk.
async function writeFactLines(path: string, facts: readonly Fact[]): Promise<SinkAnswer> {
  try {
    const file = await open(path, 'a');

    try {
      await file.appendFile(facts.map((fact) => `${JSON.stringify(fact)}\n`).join(''));
      await file.sync();
    } finally {
      await file.close();
    }

    return { kind: 'stored' };
  } catch (error) {
    return { kind: 'retry', reason: error instanceof Error ? error.message : String(error) };
  }
}
