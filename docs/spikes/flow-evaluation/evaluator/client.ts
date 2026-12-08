import type { Evaluation, HistoryEntry, Item } from '../engine/types.ts';

const childPath = new URL('./child.ts', import.meta.url).pathname;

export interface EvaluatorOptions {
  readonly bundle: string;
  readonly evaluateLimitMs: number; // the design's 100 ms
  readonly loadLimitMs: number; // the design's 2 s
  // a command to run the child under, such as `bwrap …` or `unshare -rn`
  readonly wrapper?: readonly string[];
  readonly guard?: boolean;
  readonly child?: string | undefined; // the evaluator's entry, such as a prebuilt `child.js`
}

export type EvaluatorAnswer =
  | { readonly kind: 'evaluated'; readonly evaluation: Evaluation }
  | { readonly kind: 'timed-out'; readonly limitMs: number }
  | { readonly kind: 'failed'; readonly message: string };

export interface Evaluator {
  evaluate(request: {
    flow: string;
    item: Item;
    history: readonly HistoryEntry[];
    going: readonly string[];
  }): Promise<EvaluatorAnswer>;
  load(): Promise<void>;
  stop(): void;
  readonly spawns: () => number;
}

type Child = {
  readonly process: Bun.Subprocess<'pipe', 'pipe', 'inherit'>;
  readonly waiting: Map<number, (line: Record<string, unknown>) => void>;
  readonly ready: Promise<void>;
};

// Starts the evaluator child on first use, kills it when a request passes its limit, and starts a
// new one for the next request.
export function createEvaluator(options: EvaluatorOptions): Evaluator {
  let child: Child | null = null;
  let nextID = 1;
  let spawns = 0;

  function startChild(): Child {
    spawns += 1;
    const command = [
      ...(options.wrapper ?? []),
      process.execPath,
      options.child ?? childPath,
      options.bundle,
    ];
    if (options.guard === false) command.push('--no-guard');
    const spawned = Bun.spawn(command, {
      stdin: 'pipe',
      stdout: 'pipe',
      stderr: 'inherit',
      env: {},
    });
    const waiting = new Map<number, (line: Record<string, unknown>) => void>();
    const ready = Promise.withResolvers<void>();
    void readLines(spawned.stdout, (line) => {
      const message: Record<string, unknown> = JSON.parse(line);
      if (message['ready'] === true) {
        ready.resolve();
        return;
      }
      const id = message['id'];
      if (typeof id === 'number') {
        waiting.get(id)?.(message);
        waiting.delete(id);
      }
    });
    void spawned.exited.then((code) => ready.reject(new Error(`evaluator exited with ${code}`)));
    return { process: spawned, waiting, ready: ready.promise };
  }

  async function load(): Promise<Child> {
    if (child !== null) return child;
    const started = startChild();
    child = started;
    const limit = Promise.withResolvers<void>();
    const timer = setTimeout(() => limit.reject(new Error('load timed out')), options.loadLimitMs);
    try {
      await Promise.race([started.ready, limit.promise]);
    } catch (error) {
      kill(started);
      throw error;
    } finally {
      clearTimeout(timer);
    }
    return started;
  }

  function kill(target: Child): void {
    target.process.kill('SIGKILL');
    if (child === target) child = null;
  }

  return {
    spawns: () => spawns,
    load: async () => {
      await load();
    },
    stop: () => {
      if (child !== null) kill(child);
    },
    async evaluate(request) {
      const target = await load();
      const id = nextID;
      nextID += 1;
      const answer = Promise.withResolvers<EvaluatorAnswer>();
      const timer = setTimeout(() => {
        target.waiting.delete(id);
        kill(target);
        answer.resolve({ kind: 'timed-out', limitMs: options.evaluateLimitMs });
      }, options.evaluateLimitMs);
      target.waiting.set(id, (message) => {
        clearTimeout(timer);
        const evaluation = message['evaluation'];
        answer.resolve(
          evaluation === undefined
            ? { kind: 'failed', message: String(message['error']) }
            : { kind: 'evaluated', evaluation: evaluation as Evaluation },
        );
      });
      target.process.stdin.write(`${JSON.stringify({ id, ...request })}\n`);
      target.process.stdin.flush();
      return answer.promise;
    },
  };
}

async function readLines(
  stream: ReadableStream<Uint8Array>,
  onLine: (line: string) => void,
): Promise<void> {
  const decoder = new TextDecoder();
  let buffered = '';
  for await (const chunk of stream) {
    buffered += decoder.decode(chunk, { stream: true });
    let newline = buffered.indexOf('\n');
    while (newline !== -1) {
      onLine(buffered.slice(0, newline));
      buffered = buffered.slice(newline + 1);
      newline = buffered.indexOf('\n');
    }
  }
}
