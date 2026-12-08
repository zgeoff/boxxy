import { end, hold } from '../engine/evaluate.ts';
import type { Flow, StepResult } from '../engine/types.ts';

// The hard cases for waiting detection. Each uses one step, `work`, and ends with the outcomes it
// read, so a test sees how far the flow got.

export const singleFlow: Flow = {
  name: 'single',
  steps: ['work'],
  async run(_item, { work }) {
    const done = await work!.start('a', {});
    return end(done.outcome);
  },
};

export const promiseAllFlow: Flow = {
  name: 'promise-all',
  steps: ['work'],
  async run(_item, { work }) {
    const both = await Promise.all([work!.start('a', {}), work!.start('b', {})]);
    return end(both.map((result) => result.outcome).join('+'));
  },
};

export const firstFlow: Flow = {
  name: 'first',
  steps: ['work'],
  async run(_item, { work }, { first }) {
    const runs = [work!.start('a', {}), work!.start('b', {})];
    const winner = await first(runs);
    runs[1 - winner.index]!.cancel();
    return end(`${runs[winner.index]!.key}=${winner.result.outcome}`);
  },
};

// `Promise.race` over handles that both hold results picks by array position, not by history order
export const nativeRaceFlow: Flow = {
  name: 'native-race',
  steps: ['work'],
  async run(_item, { work }) {
    const runs = [work!.start('a', {}), work!.start('b', {})];
    const winner = await Promise.race(
      runs.map(async (run) => ({ key: run.key, result: await run })),
    );
    return end(`${winner.key}=${winner.result.outcome}`);
  },
};

export const awaitedChildFlow: Flow = {
  name: 'awaited-child',
  steps: [],
  async run(item, _steps, { items }) {
    const ended = await items.file('idea', `${item.key}/part-1`, { title: 'Part one' });
    return end(`child ${ended.reason}`);
  },
};

export const foreignPromiseFlow: Flow = {
  name: 'foreign-promise',
  steps: ['work'],
  async run() {
    await new Promise(() => {});
    return end('unreachable');
  },
};

export const foreignBesideIgnoredStartFlow: Flow = {
  name: 'foreign-beside-ignored-start',
  steps: ['work'],
  async run(_item, { work }) {
    void work!.start('a', {});
    await new Promise(() => {});
    return end('unreachable');
  },
};

export const timerFlow: Flow = {
  name: 'timer',
  steps: ['work'],
  async run(_item, { work }) {
    await new Promise((resolve) => setTimeout(resolve, 1));
    const done = await work!.start('a', {});
    return end(done.outcome);
  },
};

export const clockFlow: Flow = {
  name: 'clock',
  steps: ['work'],
  async run(_item, { work }) {
    const key = Date.now() % 2 === 0 ? 'even' : 'odd';
    const done = await work!.start(key, {});
    return end(done.outcome);
  },
};

// Awaits each step through a chain of 50 nested async helpers, which costs far more than a
// handful of microtask ticks.
export const deepHelperFlow: Flow = {
  name: 'deep-helper',
  steps: ['work'],
  async run(_item, { work }) {
    const viaHelpers = async (depth: number, key: string): Promise<StepResult> =>
      depth === 0 ? work!.start(key, {}) : viaHelpers(depth - 1, key);
    const a = await viaHelpers(50, 'a');
    const b = await viaHelpers(50, 'b');
    return end(`${a.outcome}+${b.outcome}`);
  },
};

export const tryCatchFlow: Flow = {
  name: 'try-catch',
  steps: ['work', 'other'],
  async run(_item, { other }) {
    try {
      const done = await other!.start('a', {});
      return end(done.outcome);
    } catch {
      return end('swallowed');
    }
  },
};

export const throwingFlow: Flow = {
  name: 'throwing',
  steps: ['work'],
  async run(_item, { work }) {
    const done = await work!.start('a', {});
    if (done.outcome === 'built') throw new Error('the flow broke');
    return hold('never');
  },
};

export const busyLoopFlow: Flow = {
  name: 'busy-loop',
  steps: [],
  run() {
    for (;;) {
      // spins until the evaluator is killed
    }
  },
};

export const microtaskLoopFlow: Flow = {
  name: 'microtask-loop',
  steps: [],
  async run() {
    for (;;) {
      await Promise.resolve();
    }
  },
};

let evaluations = 0;

// Keeps a count in module state, which outlives one evaluation in a warm evaluator.
export const moduleStateFlow: Flow = {
  name: 'module-state',
  steps: ['work'],
  async run(_item, { work }) {
    evaluations += 1;
    const done = await work!.start(evaluations === 1 ? 'first-time' : 'later', {});
    return end(done.outcome);
  },
};
