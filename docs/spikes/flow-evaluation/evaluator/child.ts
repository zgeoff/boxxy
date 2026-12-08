// The evaluator: a child process that loads one bundle of flows and answers evaluations, one JSON
// line in and one JSON line out over its pipes.
import { drainSync } from '../engine/drains.ts';
import { evaluate } from '../engine/evaluate.ts';
import type { Flow, HistoryEntry, Item } from '../engine/types.ts';
import { installGuard } from './guard.ts';

type Request = {
  readonly id: number;
  readonly flow: string;
  readonly item: Item;
  readonly history: readonly HistoryEntry[];
  readonly going: readonly string[];
};

const bundlePath = Bun.argv[2];
if (bundlePath === undefined) throw new Error('usage: child.ts <bundle>');
if (Bun.argv[3] !== '--no-guard') installGuard();

const bundle: { flows: Readonly<Record<string, Flow>> } = await import(bundlePath);
const write = (value: unknown) => {
  Bun.write(Bun.stdout, `${JSON.stringify(value)}\n`);
};
write({ ready: true });

for await (const line of console) {
  const request: Request = JSON.parse(line);
  const flow = bundle.flows[request.flow];
  if (flow === undefined) {
    write({ id: request.id, error: `no flow ${request.flow}` });
    continue;
  }
  const evaluation = await evaluate({
    ...request,
    flow,
    attempts: 2,
    drain: drainSync,
    awaitCheck: 'any-pending',
  });
  write({ id: request.id, evaluation });
}
