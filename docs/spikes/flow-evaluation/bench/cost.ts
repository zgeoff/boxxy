// Measures what an evaluation costs: in process, through a warm evaluator child, and in a node:vm
// context. bun bench/cost.ts [--refresh=20000] [--wrapper='unshare -rn']
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import vm from 'node:vm';
import { drainSync } from '../engine/drains.ts';
import { evaluate } from '../engine/evaluate.ts';
import type { HistoryEntry } from '../engine/types.ts';
import { createEvaluator } from '../evaluator/client.ts';
import { sequenceFlow } from '../flows/sequence.ts';

const refreshCount = Number(readFlag('refresh') ?? 20_000);
const wrapper = readFlag('wrapper')?.split(' ');
const here = new URL('..', import.meta.url).pathname;

const built = await buildBundles();
const sizes = [1, 20, 200];

console.log(
  `bun ${Bun.version}, ${navigator.hardwareConcurrency} cores${wrapper ? `, wrapper: ${wrapper.join(' ')}` : ''}\n`,
);

console.log('in process: one evaluation of the sequence flow over N entries');
for (const size of sizes) {
  const request = buildRequest(size);
  const timings = await time(size === 200 ? 1_000 : 5_000, () =>
    evaluate({
      ...request,
      flow: sequenceFlow,
      attempts: 2,
      drain: drainSync,
      awaitCheck: 'any-pending',
    }),
  );
  console.log(`  ${pad(size)} entries  ${summarize(timings)}`);
}

console.log('\nevaluator child: spawn and load until it answers ready');
for (const [label, child, bundle] of [
  ['source .ts', undefined, join(here, 'flows/bundle.ts')],
  ['prebuilt .js', built.child, built.bundle],
] as const) {
  const timings: number[] = [];
  for (let run = 0; run < 10; run += 1) {
    const evaluator = createEvaluator({
      bundle,
      child,
      evaluateLimitMs: 100,
      loadLimitMs: 2_000,
      ...(wrapper ? { wrapper } : {}),
    });
    const started = performance.now();
    await evaluator.load();
    timings.push(performance.now() - started);
    evaluator.stop();
  }
  console.log(`  ${label.padEnd(12)}  ${summarize(timings)}`);
}

const evaluator = createEvaluator({
  bundle: built.bundle,
  child: built.child,
  evaluateLimitMs: 100,
  loadLimitMs: 2_000,
  ...(wrapper ? { wrapper } : {}),
});
await evaluator.load();

console.log('\nevaluator child, warm: one round trip, the 100 ms timer included');
for (const size of sizes) {
  const request = buildRequest(size);
  const timings = await time(2_000, async () => {
    const answer = await evaluator.evaluate({ ...request, flow: 'sequence' });
    if (answer.kind !== 'evaluated') throw new Error(`unexpected ${answer.kind}`);
  });
  console.log(`  ${pad(size)} entries  ${summarize(timings)}`);
}

console.log(
  `\nrefresh: ${refreshCount} items of 20 entries, one after another through one warm child`,
);
{
  const request = buildRequest(20);
  const started = performance.now();
  const timings = await time(refreshCount, async () => {
    await evaluator.evaluate({ ...request, flow: 'sequence' });
  });
  console.log(
    `  total ${((performance.now() - started) / 1000).toFixed(2)} s  ${summarize(timings)}`,
  );
}

console.log('\nkill and respawn: a busy flow, then the next answer from a new child');
{
  const timings: number[] = [];
  for (let run = 0; run < 5; run += 1) {
    const started = performance.now();
    await evaluator.evaluate({
      flow: 'busy-loop',
      item: { key: 'item-1', fields: {} },
      history: [],
      going: [],
    });
    await evaluator.evaluate({ ...buildRequest(1), flow: 'sequence' });
    timings.push(performance.now() - started);
  }
  console.log(`  ${summarize(timings)}  spawns so far: ${evaluator.spawns()}`);
}
evaluator.stop();

console.log('\nnode:vm context in this process');
{
  const source = await Bun.file(built.vm).text();
  const loads: number[] = [];
  let context: vm.Context = vm.createContext({});
  for (let run = 0; run < 10; run += 1) {
    const started = performance.now();
    context = vm.createContext({});
    vm.runInContext(source, context);
    loads.push(performance.now() - started);
  }
  console.log(`  create and load  ${summarize(loads)}`);
  const evaluateJSON: (request: string, drain: () => void) => Promise<string> =
    context['evaluateJSON'];
  for (const size of sizes) {
    const request = JSON.stringify({ ...buildRequest(size), flow: 'sequence' });
    const timings = await time(2_000, () => evaluateJSON(request, drainSync));
    console.log(`  ${pad(size)} entries  ${summarize(timings)}`);
  }
}

function buildRequest(size: number): {
  item: { key: string; fields: { count: number } };
  history: HistoryEntry[];
  going: string[];
} {
  const history: HistoryEntry[] = Array.from({ length: size }, (_, index) => ({
    kind: 'attempt',
    sequence: index + 1,
    key: `work/${index + 1}`,
    step: 'work',
    input: { index: index + 1 },
    settled: 'done',
    outcome: 'built',
    value: 1,
  }));
  // one more step than the history holds, so the flow waits on it
  return { item: { key: 'item-1', fields: { count: size + 1 } }, history, going: [] };
}

async function time(runs: number, body: () => unknown): Promise<number[]> {
  for (let run = 0; run < Math.min(200, runs); run += 1) await body();
  const timings: number[] = [];
  for (let run = 0; run < runs; run += 1) {
    const started = performance.now();
    await body();
    timings.push(performance.now() - started);
  }
  return timings;
}

function summarize(timings: number[]): string {
  const sorted = [...timings].sort((a, b) => a - b);
  const at = (share: number) =>
    sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * share))]!;
  const format = (ms: number) => (ms < 1 ? `${(ms * 1000).toFixed(0)} µs` : `${ms.toFixed(2)} ms`);
  return `p50 ${format(at(0.5))}  p99 ${format(at(0.99))}  max ${format(sorted.at(-1)!)}  (n=${timings.length})`;
}

function pad(size: number): string {
  return String(size).padStart(3);
}

function readFlag(name: string): string | undefined {
  return Bun.argv.find((arg) => arg.startsWith(`--${name}=`))?.slice(name.length + 3);
}

async function buildBundles(): Promise<{ child: string; bundle: string; vm: string }> {
  const outdir = mkdtempSync(join(tmpdir(), 'boxxy-spike-'));
  const build = async (entry: string, format: 'esm' | 'iife', target: 'bun' | 'browser') => {
    const result = await Bun.build({
      entrypoints: [join(here, entry)],
      outdir,
      format,
      target,
      naming: '[name].js',
    });
    if (!result.success) throw new Error(result.logs.join('\n'));
    return result.outputs[0]!.path;
  };
  return {
    child: await build('evaluator/child.ts', 'esm', 'bun'),
    bundle: await build('flows/bundle.ts', 'esm', 'bun'),
    vm: await build('bench/vm-entry.ts', 'iife', 'browser'),
  };
}
