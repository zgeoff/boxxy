#!/usr/bin/env bun
import { isRecord } from '@zgeoff/std';
import { startCLI } from './start-cli.ts';

const manifest: unknown = await Bun.file(new URL('../package.json', import.meta.url)).json();

process.exitCode = await startCLI({
  argv: process.argv.slice(2),
  version: isRecord(manifest) ? String(manifest['version']) : '0.0.0',
  root: process.cwd(),
  serverURL: process.env['BOXXY_URL'] ?? null,
  serverToken: process.env['BOXXY_TOKEN'] ?? null,
  fetch,
  io: {
    writeStdout: (text) => {
      process.stdout.write(text);
    },
    writeStderr: (text) => {
      process.stderr.write(text);
    },
    readTextFile: (file) => Bun.file(file).text(),
  },

  // Only a command that asks for the signal listens for Ctrl-C, so any other command still exits
  // on it at once.
  createInterruptSignal: () => {
    const interrupt = new AbortController();

    process.once('SIGINT', () => {
      interrupt.abort();
    });

    return interrupt.signal;
  },
});
