export interface NoteDeploymentOptions {
  // the flow's `run`, as JavaScript source with `kit` in scope
  readonly run?: string;

  // the draft recipe's `prompt` setting, a deployment file
  readonly prompt?: string;

  // the outcomes of the `draft` step, as JavaScript source of zod shapes with `z` in scope
  readonly outcomes?: string;

  // the `write` flow's `receives`, as JavaScript source of zod shapes with `z` in scope
  readonly receives?: string;

  // JavaScript source run at the top of the module, such as a throw
  readonly preamble?: string;

  // the `writing` plug-in's settings schema, as JavaScript source with `z` in scope; the deployment
  // then sets the plug-in's settings to `{}`
  readonly pluginSettings?: string;

  // true: the `writing` plug-in declares a `notify` reporter, and the `write` flow sends a `status`
  // report of `{ text }` through it
  readonly reports?: boolean;

  // true: the `writer` worker can continue an earlier run's session
  readonly canContinue?: boolean;

  // the draft recipe's budget of returns; the kit's default when left out
  readonly returnedMax?: number;

  // true: the `note` item type picks the `write` flow with a route, in place of naming it
  readonly routed?: boolean;

  // Sources on the `note-reported` event, whose payload is `{ brief }`. Each `file` is JavaScript
  // source of a function with `kit` in scope. The `writing` plug-in then declares the event.
  readonly sources?: readonly { readonly name: string; readonly file: string }[];
}

// The source of one CommonJS deployment for the fake bundler: a `writing` plug-in with a `draft`
// step and its `writer` worker, a `write` flow, a `note` item type, a `drafts` limit and an `all`
// pool.
export function buildNoteDeployment(options: NoteDeploymentOptions = {}): string {
  return `
const { z } = require('zod');
const kit = require('@boxxy/kit');
${options.preamble ?? ''}
const draft = kit.defineStep({
  name: 'draft',
  input: z.object({ brief: z.string() }),
  outcomes: ${options.outcomes ?? '{ drafted: z.object({ text: z.string() }) }'},
});
const writer = kit.defineWorker({ name: 'writer', settings: z.object({ prompt: kit.deploymentFile() })${options.canContinue === true ? ', can: { continue: true }' : ''} });
const notify = kit.defineReporter({ name: 'notify', settings: z.object({}) });
const noteReported = { kind: 'event', name: 'note-reported', payload: z.object({ brief: z.string() }) };
const writing = kit.definePlugin({ name: 'writing', steps: [draft], workers: [writer]${options.sources === undefined ? '' : ', events: [noteReported]'}${options.reports === true ? ', reporters: [notify]' : ''}${options.pluginSettings === undefined ? '' : `, settings: ${options.pluginSettings}`} });
const draftV1 = kit.defineRecipe(draft, {
  name: 'draft-v1',
  worker: writer,
  settings: { prompt: ${JSON.stringify(options.prompt ?? 'prompts/draft.md')} },
  attempts: 2,${options.returnedMax === undefined ? '' : `\n  returnedMax: ${options.returnedMax},`}
  timeoutMinutes: null,
});
const write = kit.defineFlow({
  name: 'write',
  input: z.object({ brief: z.string() }),
  steps: { draft },
  recipes: { draft: draftV1 },
  receives: ${options.receives ?? '{ nudge: z.object({ note: z.string() }) }'},${options.reports === true ? '\n  reports: { status: z.object({ text: z.string() }) },\n  reporters: { status: { via: notify, settings: {} } },' : ''}
  run: ${options.run ?? "async (item, steps) => { await steps.draft.start('draft/1', { brief: item.fields.brief }); return kit.end('drafted'); }"},
});
const note = kit.defineItemType({ name: 'note', schema: z.object({ brief: z.string() }), ${options.routed === true ? 'route: () => write' : 'flow: write'} });
module.exports = {
  default: kit.defineDeployment({
    plugins: [writing],
    itemTypes: [note],${
      options.sources === undefined
        ? ''
        : `
    sources: [${options.sources.map((source) => `kit.defineSource({ name: ${JSON.stringify(source.name)}, on: noteReported, file: ${source.file} })`).join(', ')}],`
    }
    limits: [kit.defineLimit({ name: 'drafts', max: 2, counts: { worker: writer } })],
    pools: [kit.definePool({ name: 'all', takes: { step: draft }, order: (run) => [run.wantedAt] })],${options.pluginSettings === undefined ? '' : '\n    settings: { writing: {} },'}
  }),
};
`;
}
