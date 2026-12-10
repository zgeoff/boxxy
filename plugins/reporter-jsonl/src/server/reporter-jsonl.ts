import { open } from 'node:fs/promises';
import type { FileHandle } from 'node:fs/promises';
import type { Plugin } from '@boxxy/kit';
import { hostReporter } from '@boxxy/kit/server';
import type { Delivery, DeliveryAnswer, FunctionBody, ReporterPort } from '@boxxy/kit/server';
import type { WorkerPort } from '@boxxy/model';
import { jsonlFile } from '../jsonl-file.ts';
import { reporterJsonlPlugin } from '../reporter-jsonl-plugin.ts';

export interface ReporterJsonlConfig {
  // the file each delivery is appended to, as one JSON line
  readonly path: string;
}

// The shape the server takes from a plug-in's server entry.
export interface ReporterJsonlPlugin {
  readonly plugin: Plugin;
  readonly hosts: Readonly<Record<string, WorkerPort>>;
  readonly functions: Readonly<Record<string, FunctionBody>>;
  readonly reporters: Readonly<Record<string, ReporterPort>>;
}

export function reporterJsonl(config: ReporterJsonlConfig): ReporterJsonlPlugin {
  return {
    plugin: reporterJsonlPlugin,
    hosts: {},
    functions: {},
    reporters: {
      [jsonlFile.name]: hostReporter(jsonlFile, (delivery) =>
        writeDeliveryLine(config.path, delivery),
      ),
    },
  };
}

// One append per delivery, flushed before the answer, so `delivered` means the line is on disk.
async function writeDeliveryLine(path: string, delivery: Delivery): Promise<DeliveryAnswer> {
  try {
    const file = await open(path, 'a+');

    try {
      await file.appendFile(`${await readLineStart(file)}${JSON.stringify(delivery)}\n`);
      await file.sync();
    } finally {
      await file.close();
    }

    return { kind: 'delivered' };
  } catch (error) {
    return { kind: 'retry', reason: error instanceof Error ? error.message : String(error) };
  }
}

// A write cut off partway leaves a last line with no newline. Starting the next write on a new line
// keeps that write's first line whole.
async function readLineStart(file: FileHandle): Promise<string> {
  const stats = await file.stat();

  if (stats.size === 0) {
    return '';
  }

  const last = await file.read(new Uint8Array(1), 0, 1, stats.size - 1);

  return last.buffer[0] === 0x0a ? '' : '\n';
}
