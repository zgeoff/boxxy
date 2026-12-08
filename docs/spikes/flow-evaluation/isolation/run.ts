// Runs the probe under each way of starting the evaluator, and times a bare start under each.
// bun isolation/run.ts
import { dirname } from 'node:path';
import { createEvaluator, type EvaluatorAnswer } from '../evaluator/client.ts';

const probe = new URL('./probe.ts', import.meta.url).pathname;
const probeFolder = dirname(probe);
const bun = process.execPath;
const node = (await Bun.$`node -p process.execPath`.quiet().nothrow()).text().trim();

const bwrap = [
  'bwrap',
  '--unshare-all',
  '--die-with-parent',
  '--new-session',
  '--clearenv',
  '--ro-bind',
  '/usr/lib',
  '/usr/lib',
  '--ro-bind',
  '/usr/lib64',
  '/usr/lib64',
  '--symlink',
  'usr/lib',
  '/lib',
  '--symlink',
  'usr/lib64',
  '/lib64',
  '--ro-bind',
  bun,
  bun,
  '--ro-bind',
  probeFolder,
  probeFolder,
  '--proc',
  '/proc',
  '--dev',
  '/dev',
  '--tmpfs',
  '/tmp',
];

const nodePermission = ['--permission', `--allow-fs-read=${probe}`];

const runs: { label: string; command: string[]; env?: Record<string, string> }[] = [
  { label: 'bun', command: [bun, probe], env: { ...process.env } as Record<string, string> },
  { label: 'bun, empty env', command: [bun, probe], env: {} },
  { label: 'unshare -rn bun', command: ['unshare', '-rn', bun, probe], env: {} },
  { label: 'bwrap bun', command: [...bwrap, bun, probe], env: {} },
  ...(node === ''
    ? []
    : [
        { label: 'node --permission', command: [node, ...nodePermission, probe], env: {} },
        {
          label: 'unshare -rn node --permission',
          command: ['unshare', '-rn', node, ...nodePermission, probe],
          env: {},
        },
      ]),
];

const table: Record<string, Record<string, string>> = {};
for (const run of runs) {
  const spawned = Bun.spawnSync(run.command, { env: run.env ?? {}, stderr: 'pipe' });
  const output = spawned.stdout.toString().trim();
  table[run.label] = output.startsWith('{')
    ? JSON.parse(output)
    : { failed: `exit ${spawned.exitCode}` };
}

const probes = [...new Set(Object.values(table).flatMap((results) => Object.keys(results)))];
console.log(`| probe | ${runs.map((run) => run.label).join(' | ')} |`);
console.log(`| --- | ${runs.map(() => '---').join(' | ')} |`);
for (const name of probes) {
  console.log(`| ${name} | ${runs.map((run) => table[run.label]?.[name] ?? '').join(' | ')} |`);
}

console.log('\nstart and exit of `bun -e 0` under each wrapper, p50 of 20');
for (const [label, prefix] of [
  ['bun', []],
  ['unshare -rn bun', ['unshare', '-rn']],
  ['bwrap bun', bwrap],
] as const) {
  const timings: number[] = [];
  for (let run = 0; run < 20; run += 1) {
    const started = performance.now();
    Bun.spawnSync([...prefix, bun, '-e', '0'], { env: {} });
    timings.push(performance.now() - started);
  }
  timings.sort((a, b) => a - b);
  console.log(`  ${label.padEnd(16)} ${timings[10]!.toFixed(2)} ms`);
}

console.log('\nthe evaluator under bwrap, with only the spike folder bound');
{
  const spikeFolder = dirname(probeFolder);
  const wrapper = bwrap.map((arg) => (arg === probeFolder ? spikeFolder : arg));
  const evaluator = createEvaluator({
    bundle: `${spikeFolder}/flows/bundle.ts`,
    evaluateLimitMs: 100,
    loadLimitMs: 2_000,
    wrapper,
  });
  const started = performance.now();
  await evaluator.load();
  const loadMs = performance.now() - started;
  const timings: number[] = [];
  let answer: EvaluatorAnswer | null = null;
  for (let run = 0; run < 2_000; run += 1) {
    const sent = performance.now();
    answer = await evaluator.evaluate({
      flow: 'land',
      item: { key: 'item-1', fields: { spec: 's', repo: 'acme/web' } },
      history: [],
      going: [],
    });
    timings.push(performance.now() - sent);
  }
  evaluator.stop();
  timings.sort((a, b) => a - b);
  console.log(
    `  load ${loadMs.toFixed(2)} ms, round trip p50 ${(timings[1_000]! * 1000).toFixed(0)} µs, answer: ${answer?.kind}`,
  );
}
