export interface StampDeploymentOptions {
  // the flow's `run`, as JavaScript source with `kit` in scope
  readonly run?: string;

  // the schema of the `goAhead` message, as JavaScript source with `z` in scope
  readonly goAhead?: string;
}

// One CommonJS deployment for the fake bundler: the `memo` item type runs the `stamp` flow, whose one
// attempt at the `stamping` plug-in's `stamp` function, under a 20-minute timeout, ends it, and which sends `status` reports to
// `notify` and receives `goAhead` messages, by default with `stamp` as the choice a sender omits.
export function buildStampDeployment(options: StampDeploymentOptions = {}): string {
  return `
const { z } = require('zod');
const kit = require('@boxxy/kit');
const stamp = kit.defineStep({
  name: 'stamp',
  input: z.object({ text: z.string() }),
  outcomes: { stamped: z.object({ text: z.string() }) },
});
const stampFunction = kit.defineFunction({ name: 'stamp', step: stamp, settings: z.object({ mark: z.string() }) });
const notify = kit.defineReporter({ name: 'notify', settings: z.object({}) });
const stamping = kit.definePlugin({ name: 'stamping', steps: [stamp], functions: [stampFunction], reporters: [notify] });
const stampV1 = kit.defineRecipe(stamp, {
  name: 'stamp-v1',
  worker: kit.fn(stampFunction),
  settings: { mark: '!' },
  attempts: 1,
  timeoutMinutes: 20,
});
const flow = kit.defineFlow({
  name: 'stamp',
  input: z.object({ text: z.string() }),
  steps: { stamp },
  recipes: { stamp: stampV1 },
  receives: { goAhead: ${options.goAhead ?? "z.object({ choice: z.enum(['stamp', 'skip']).default('stamp') })"} },
  reports: { status: z.object({ text: z.string() }) },
  reporters: { status: { via: notify, settings: {} } },
  run: ${options.run ?? "async (item, steps) => { const stamped = await steps.stamp.start('stamp/1', { text: item.fields.text }); return kit.end('stamped', stamped.value); }"},
});
const memo = kit.defineItemType({ name: 'memo', schema: z.object({ text: z.string() }), flow });
module.exports = {
  default: kit.defineDeployment({
    plugins: [stamping],
    itemTypes: [memo],
    limits: [],
    pools: [kit.definePool({ name: 'all', takes: { step: stamp }, order: (run) => [run.wantedAt] })],
  }),
};
`;
}
