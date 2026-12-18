import type { Plugin } from '@boxxy/kit';
import { hostFunction } from '@boxxy/kit/server';
import type { Feed, FunctionBody, ProcessBody } from '@boxxy/kit/server';
import { hostProcess } from '@boxxy/worker-process/server';
import { z } from 'zod';
import {
  carefulDraftProcess,
  outlineFunction,
  proofreadFunction,
  quickDraftFunction,
  writingPlugin,
} from '../writing-plugin.ts';
import { createPitchFeed } from './create-pitch-feed.ts';
import type { PitchFeedOptions } from './create-pitch-feed.ts';

// The shape the server takes from a plug-in's server entry.
export interface WritingServerPlugin {
  readonly plugin: Plugin;
  readonly hosts: Readonly<Record<string, never>>;
  readonly functions: Readonly<Record<string, FunctionBody>>;
  readonly feeds: Readonly<Record<string, Feed>>;
}

// The writing plug-in's functions, and its feed of pitches. Pass `writingProcesses` to the process worker's `processes` in
// the server install, because its `proc` worker runs every process body.
export function writingServer(pitches: PitchFeedOptions): WritingServerPlugin {
  return {
    plugin: writingPlugin,
    hosts: {},
    feeds: { 'pitch-received': createPitchFeed(pitches) },
    functions: {
      [outlineFunction.name]: hostFunction(outlineFunction, (input, ctx) =>
        Promise.resolve(buildOutline(input, ctx.settings.maxWords)),
      ),
      [quickDraftFunction.name]: hostFunction(quickDraftFunction, (input) =>
        Promise.resolve({
          outcome: 'drafted' as const,
          value: { text: buildDraftText(input.topic, input.sections) },
        }),
      ),
      [proofreadFunction.name]: hostFunction(proofreadFunction, (input, ctx) =>
        Promise.resolve(buildProofread(input.text, ctx.settings.mark)),
      ),
    },
  };
}

// Bun prints the draft as one line of JSON, the same text the quick draft gives.
const draftScript = String.raw`const { topic, sections } = JSON.parse(process.argv[1]); console.log(JSON.stringify({ text: [topic, ...sections].join("\n\n") }));`;
const draftedSchema = z.object({ text: z.string() });

// The careful draft runs as a command of its own, in the folder the process worker gives it.
export const writingProcesses: readonly ProcessBody[] = [
  hostProcess(carefulDraftProcess, {
    command: (input) => [process.execPath, '--eval', draftScript, JSON.stringify(input)],
    env: () => ({}),
    outcome: (_folder, exit) => {
      const printed = draftedSchema.parse(JSON.parse(exit.stdout));

      return Promise.resolve({ result: { outcome: 'drafted', value: printed } });
    },
  }),
];

interface OutlineRequest {
  readonly topic: string;
  readonly words: number;
}

function buildOutline(request: OutlineRequest, maxWords: number) {
  if (request.words > maxWords) {
    return {
      outcome: 'refused' as const,
      value: { reason: `${request.words} words is more than one outline holds (${maxWords})` },
    };
  }

  return {
    outcome: 'outlined' as const,
    value: { sections: ['Opening', 'Middle', 'Close'].map((part) => `${part}: ${request.topic}`) },
  };
}

function buildDraftText(topic: string, sections: readonly string[]): string {
  return [topic, ...sections].join('\n\n');
}

function buildProofread(text: string, mark: string) {
  const notes = text
    .split('\n')
    .filter((line) => line.includes(mark))
    .map((line) => `resolve "${mark}" in: ${line}`);

  if (notes.length === 0) {
    return { outcome: 'clean' as const, value: {} };
  }

  return { outcome: 'marked' as const, value: { notes } };
}
