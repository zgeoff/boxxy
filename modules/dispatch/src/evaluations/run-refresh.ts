import type { Evaluation, Evaluator, FlowFault, Intent, Result, Version } from '@boxxy/engine';
import type { Filing } from '@boxxy/kit';
import type { HistoryEntry } from '@boxxy/model';
import invariant from 'tiny-invariant';
import { match } from 'ts-pattern';
import { draftExpiredReason } from '../constants.ts';
import type {
  DispatchStore,
  GoingKey,
  RecipeRanWith,
  StoreTransaction,
  StoredItem,
  WantedRun,
  WantedTime,
} from '../types.ts';
import { writeCancelEntry } from '../utils/write-cancel-entry.ts';
import { writeFiling } from '../utils/write-filing.ts';
import { writeItemEnded } from '../utils/write-item-ended.ts';
import type { UnplacedRun } from './collect-wanted-runs.ts';
import { collectWantedRuns } from './collect-wanted-runs.ts';
import { toScopedKey } from './to-scoped-key.ts';
import { toUnscopedKey } from './to-unscoped-key.ts';
import { writeReportEntry } from './write-report-entry.ts';

export interface RefreshInput {
  readonly store: DispatchStore;
  readonly evaluator: Pick<Evaluator, 'evaluate' | 'route' | 'order'>;

  // the live version: items on `live` run on it, and its pools place every run
  readonly live: Version;

  // a pinned item's version, or null once the server no longer keeps it
  readonly findVersion: (hash: string) => Version | null;

  // what each recipe of a version fixes for an attempt, by recipe name
  readonly ranWith: (version: Version) => Readonly<Record<string, RecipeRanWith>>;

  // ms since the epoch
  readonly now: number;
}

// Evaluates each stale open item until it is fresh, and answers how many were stale. An item that
// a flow files is stored stale, so the next call evaluates it. An item on `live` evaluated under
// another version counts a change first, so a new live version makes it stale.
export async function runRefresh(input: RefreshInput): Promise<number> {
  const stale = await input.store.withTransaction(async (transaction) => {
    await transaction.writeLiveChange(input.live.hash);

    return transaction.readStaleItems();
  });

  for (const key of stale) {
    await runItemRefresh(input, key);
  }

  return stale.length;
}

// Evaluates the item again while it stays stale: when its change count moved during the
// evaluation, or its own write added entries. A pinned item whose version is gone, or a try item
// held by its draft's expiry, stays stale.
async function runItemRefresh(input: RefreshInput, key: string): Promise<void> {
  for (;;) {
    const state = await input.store.withTransaction((transaction) =>
      readRefreshState(transaction, key),
    );

    if (state === null) {
      return;
    }

    const version =
      state.item.version.kind === 'live'
        ? input.live
        : input.findVersion(state.item.version.version);

    if (version === null) {
      return;
    }

    const refresh = await runEvaluation(input, state, version);

    await input.store.withTransaction((transaction) =>
      writeRefresh(transaction, refresh, input.now),
    );
  }
}

interface RefreshState {
  readonly item: StoredItem;

  // the change count the evaluation is computed at
  readonly changes: number;

  // the record sequence of the fact that caused the evaluation
  readonly cause: number;
  readonly history: readonly HistoryEntry[];
  readonly going: readonly GoingKey[];
  readonly returned: Readonly<Record<string, number>>;
  readonly wantedTimes: readonly WantedTime[];

  // each key the item has filed under, as the store holds them
  readonly filings: readonly string[];
}

// null for an item that is ended, fresh, or not in the store
async function readRefreshState(
  transaction: StoreTransaction,
  key: string,
): Promise<RefreshState | null> {
  const item = await transaction.readItem(key);
  const changes = await transaction.readChanges(key);
  const evaluated = await transaction.readEvaluatedChanges(key);

  if (item === null || item.ended !== null || changes === null || changes === evaluated) {
    return null;
  }

  // The stored hold outlasts the server's memory of the draft, a restart included.
  const stored = await transaction.readEvaluation(key);

  const verdict = stored?.verdict;

  if (item.try !== null && verdict?.kind === 'hold' && verdict.reason === draftExpiredReason) {
    return null;
  }

  const cause = await transaction.readCause(key);

  invariant(cause !== null, `the item ${key} counted a change with no fact`);

  return {
    item,
    changes,
    cause,
    history: await transaction.readHistory(key),
    going: await transaction.readGoing(key),
    returned: await transaction.readReturnCounts(key),
    wantedTimes: await transaction.readWantedTimes(key),
    filings: await transaction.readFilings(key),
  };
}

interface Refresh {
  readonly state: RefreshState;
  readonly version: Version;
  readonly evaluation: Evaluation;
  readonly wanted: readonly WantedRun[];

  // the flow each filing new to the store routes to, by the key the store holds it under
  readonly routes: ReadonlyMap<string, string>;

  // each filing's stored key that the store held no item under at the filing checks
  readonly unheld: readonly string[];
}

// The engine sees the keys the flow wrote, so a try item's scoped filing keys lose their scope on
// the way in. A filing check or an order that fails holds the item, as a fault of the flow does.
async function runEvaluation(
  input: RefreshInput,
  state: RefreshState,
  version: Version,
): Promise<Refresh> {
  const evaluation = await input.evaluator.evaluate({
    version: version.hash,
    flow: state.item.flow,
    item: {
      key: state.item.key,
      type: state.item.type,
      title: state.item.title,
      body: state.item.body ?? '',
      fields: state.item.fields,
    },
    history: state.history.map((entry) => toUnscopedEntry(state.item.try, entry)),
    going: state.going.map((going) =>
      going.effect.kind === 'file'
        ? { key: toUnscopedKey(state.item.try, going.key), effect: going.effect }
        : going,
    ),
    returned: state.returned,
  });

  const unchecked = { state, version, wanted: [], routes: new Map<string, string>(), unheld: [] };

  if (evaluation.faults.length > 0) {
    return { ...unchecked, evaluation };
  }

  const checks = await runFilingChecks(input, state, version, evaluation.intents);

  const routes = checks.routes;
  const unwritten = { ...unchecked, unheld: checks.unheld };

  if (!routes.ok) {
    return { ...unwritten, evaluation: buildHeld(evaluation, routes.failure) };
  }

  if (evaluation.verdict.kind === 'end') {
    return { ...unwritten, evaluation, routes: routes.value };
  }

  const cancelled = new Set(
    evaluation.intents.filter((intent) => intent.kind === 'cancel').map((intent) => intent.key),
  );

  const unplaced = collectWantedRuns({
    item: state.item,
    runsOn: state.item.version.kind === 'live' ? 'live' : 'draft',
    intents: evaluation.intents.filter((intent) => !cancelled.has(intent.key)),
    recipes: version.manifest.recipes,
    ranWith: input.ranWith(version),
    wantedTimes: state.wantedTimes,
    now: input.now,
  });

  const wanted = await runPlacing(input, state.item, unplaced);

  if (!wanted.ok) {
    return { ...unwritten, evaluation: buildHeld(evaluation, wanted.failure) };
  }

  return { ...unwritten, evaluation, wanted: wanted.value, routes: routes.value };
}

// Only a filing key is scoped: a step's, a report's and a retry's keys are stored as the flow wrote
// them, even when they start with the try id.
function toUnscopedEntry(tryID: string | null, entry: HistoryEntry): HistoryEntry {
  return entry.kind === 'filed-item-ended'
    ? { ...entry, key: toUnscopedKey(tryID, entry.key) }
    : entry;
}

interface FilingChecks {
  // each filing's stored key that the store held no item under at the check
  readonly unheld: readonly string[];
  readonly routes: Result<Map<string, string>, FlowFault>;
}

async function runFilingChecks(
  input: RefreshInput,
  state: RefreshState,
  version: Version,
  intents: readonly Intent[],
): Promise<FilingChecks> {
  const filings = intents.flatMap((intent) =>
    intent.kind === 'file' ? [{ ...intent, stored: toScopedKey(state.item.try, intent.key) }] : [],
  );

  if (filings.length === 0) {
    return { unheld: [], routes: { ok: true, value: new Map() } };
  }

  const held = await input.store.withTransaction((transaction) =>
    readHeldItems(
      transaction,
      filings.map((filing) => filing.stored),
    ),
  );

  const checked = filings.map((filing) => ({
    key: filing.key,
    filing: filing.filing,
    stored: filing.stored,
    holder: held.get(filing.stored) ?? null,
  }));

  return {
    unheld: checked.flatMap((filing) => (filing.holder === null ? [filing.stored] : [])),
    routes: await runFilingRoutes(input, state, version, checked),
  };
}

// each item the store holds under one of the keys, by its key
async function readHeldItems(
  transaction: StoreTransaction,
  keys: readonly string[],
): Promise<Map<string, StoredItem>> {
  const held = new Map<string, StoredItem>();

  for (const key of keys) {
    const item = await transaction.readItem(key);

    if (item !== null) {
      held.set(key, item);
    }
  }

  return held;
}

interface StoredFiling {
  readonly key: string;
  readonly filing: Filing;

  // the key the store holds the filing under
  readonly stored: string;

  // the item the store held under that key at the check
  readonly holder: StoredItem | null;
}

// Checks that a new filing's version has its item type and routes it, and that a filing under a held
// key binds to an item of the filing item's try. Answers each new item's flow by its stored key, or
// the first fault.
async function runFilingRoutes(
  input: RefreshInput,
  state: RefreshState,
  version: Version,
  filings: readonly StoredFiling[],
): Promise<Result<Map<string, string>, FlowFault>> {
  const routes = new Map<string, string>();

  for (const filing of filings) {
    if (filing.holder !== null) {
      if (filing.holder.try !== state.item.try) {
        return {
          ok: false,
          failure: {
            kind: 'filing-refused',
            key: filing.key,
            issues: [`the item ${filing.stored} runs outside the try of the item that files it`],
          },
        };
      }

      continue;
    }

    if (!version.manifest.itemTypes.some((itemType) => itemType.name === filing.filing.type)) {
      return {
        ok: false,
        failure: { kind: 'unknown-item-type', key: filing.key, filedType: filing.filing.type },
      };
    }

    const routed = await input.evaluator.route({
      version: version.hash,
      item: { ...filing.filing, key: filing.stored, body: filing.filing.body ?? '' },
    });

    if (!routed.ok) {
      return {
        ok: false,
        failure: { kind: 'filing-refused', key: filing.key, issues: collectIssues(routed.failure) },
      };
    }

    routes.set(filing.stored, routed.value.flow);
  }

  return { ok: true, value: routes };
}

function collectIssues(fault: FlowFault): readonly string[] {
  return match(fault)
    .returnType<readonly string[]>()
    .with({ kind: 'fields-refused' }, (refused) => refused.issues)
    .with({ kind: 'threw' }, (threw) => [threw.message])
    .with({ kind: 'timed-out' }, (timedOut) => [
      `the route passed the ${timedOut.limitMs} ms limit`,
    ])
    .otherwise((other) => [other.kind]);
}

function buildHeld(evaluation: Evaluation, fault: FlowFault): Evaluation {
  return {
    intents: [],
    verdict: { kind: 'hold', reason: 'flow fault', key: null },
    reads: evaluation.reads,
    awaits: evaluation.awaits,
    faults: [fault],
  };
}

// Places each run in the live version's evaluator.
async function runPlacing(
  input: RefreshInput,
  item: StoredItem,
  runs: readonly UnplacedRun[],
): Promise<Result<WantedRun[], FlowFault>> {
  if (runs.length === 0) {
    return { ok: true, value: [] };
  }

  const places = await input.evaluator.order({
    version: input.live.hash,
    runs: runs.map((run) => ({
      fields: run.fields,
      view: {
        item: item.fields,
        step: run.step,
        recipe: run.recipe,
        wantedAt: run.wantedAt,
        filedAt: item.filedAt,
      },
    })),
  });

  if (!places.ok) {
    return places;
  }

  return {
    ok: true,
    value: runs.map((run, index) => {
      const place = places.value[index];

      invariant(place !== undefined, `the evaluator placed no run ${run.key}`);

      return { ...run, pool: place.pool, sortKey: place.sortKey };
    }),
  };
}

// One store transaction, written only while the item stays open and stale at the change count read
// before the evaluation. Each entry it writes under a key the flow read counts a change, which
// leaves the item stale for the next evaluation.
async function writeRefresh(
  transaction: StoreTransaction,
  refresh: Refresh,
  now: number,
): Promise<void> {
  const item = refresh.state.item;

  const changes = await transaction.readChanges(item.key);
  const evaluated = await transaction.readEvaluatedChanges(item.key);
  const current = await transaction.readItem(item.key);

  if (
    changes !== refresh.state.changes ||
    evaluated === refresh.state.changes ||
    current?.ended !== null
  ) {
    return;
  }

  // A filing binds to an item filed under its key since the check, and that item could run outside
  // the try, so the write waits for the next evaluation to check it.
  const held = await readHeldItems(transaction, refresh.unheld);

  if (held.size > 0) {
    return;
  }

  // The stored reads decide which of the entries below count a change, so they go in first.
  await transaction.writeEvaluation({
    item: item.key,
    changes: refresh.state.changes,
    evaluation: {
      version: refresh.version.hash,
      flow: item.flow,
      trigger: refresh.state.cause,
      verdict: refresh.evaluation.verdict,
      reads: refresh.evaluation.reads,
      awaits: refresh.evaluation.awaits,
      filings: collectFilings(refresh),
      faults: refresh.evaluation.faults,
    },
    wanted: refresh.wanted,
  });

  for (const intent of refresh.evaluation.intents) {
    await writeIntent(transaction, refresh, intent, now);
  }

  const verdict = refresh.evaluation.verdict;

  if (verdict.kind === 'end') {
    await writeItemEnded(transaction, {
      item,
      reason: verdict.reason,
      value: verdict.value ?? null,
      version: refresh.version.hash,
      now,
    });
  }
}

// A filing stays bound to its key for the life of the item, so an evaluation that faults or files
// nothing keeps the filings stored before it.
function collectFilings(refresh: Refresh): string[] {
  const item = refresh.state.item;

  const filed = refresh.evaluation.intents.flatMap((intent) =>
    intent.kind === 'file' ? [toScopedKey(item.try, intent.key)] : [],
  );

  return [...new Set([...refresh.state.filings, ...filed])];
}

function writeIntent(
  transaction: StoreTransaction,
  refresh: Refresh,
  intent: Intent,
  now: number,
): Promise<void> {
  const item = refresh.state.item;

  return match(intent)
    .returnType<Promise<void>>()
    .with({ kind: 'start' }, () => Promise.resolve())
    .with({ kind: 'cancel' }, (cancel) => {
      const start = refresh.evaluation.intents.find(
        (candidate) => candidate.kind === 'start' && candidate.key === cancel.key,
      );

      invariant(
        start?.kind === 'start',
        `the flow cancelled ${cancel.key}, which it never started`,
      );

      return writeCancelEntry(transaction, {
        item: item.key,
        itemType: item.type,
        flow: item.flow,
        key: cancel.key,
        step: start.step,
        version: refresh.version.hash,
        try: item.try !== null,
        by: 'flow',
        now,
      });
    })
    .with({ kind: 'report' }, (report) => {
      const binding = refresh.version.manifest.reporters.find(
        (candidate) => candidate.flow === item.flow && candidate.report === report.report,
      );

      invariant(binding, `the flow ${item.flow} binds its report ${report.report} to no reporter`);

      return writeReportEntry(transaction, {
        item: item.key,
        key: report.key,
        report: report.report,
        value: report.value,
        reporter: binding.reporter,
        version: refresh.version.hash,
        try: item.try !== null,
        now,
      });
    })
    .with({ kind: 'file' }, (file) => writeFiled(transaction, refresh, file, now))
    .exhaustive();
}

interface FileIntent {
  readonly key: string;
  readonly filing: Filing;
}

// A filing under a key the store holds files nothing, and binds to the item that holds the key. A
// filing that binds to an item that has ended gets its `filed-item-ended` entry at once.
async function writeFiled(
  transaction: StoreTransaction,
  refresh: Refresh,
  file: FileIntent,
  now: number,
): Promise<void> {
  const parent = refresh.state.item;
  const key = toScopedKey(parent.try, file.key);

  const held = await transaction.readItem(key);

  if (held === null) {
    const flow = refresh.routes.get(key);

    invariant(flow !== undefined, `the filing ${key} was never routed`);

    await writeFiling(transaction, {
      item: {
        key,
        type: file.filing.type,
        title: file.filing.title,
        body: file.filing.body ?? null,
        fields: file.filing.fields,
        version: parent.version,
        flow,
        filedBy: { by: 'flow', parent: parent.key, trigger: refresh.state.cause },
        try: parent.try,
        filedAt: now,
        copy: null,
      },
      version: refresh.version.hash,
    });

    return;
  }

  if (held.ended !== null) {
    await transaction.writeHistoryEntry({
      kind: 'filed-item-ended',
      item: parent.key,
      key,
      reason: held.ended.reason,
      value: held.ended.value,
    });
  }
}
