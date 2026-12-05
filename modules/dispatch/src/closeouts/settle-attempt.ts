import type {
  AttemptRow,
  EngineOutcome,
  Instant,
  ItemKindName,
  ItemView,
  LoadedRules,
  OutcomeName,
  RepoName,
  StoreChange,
  StoreTx,
} from '@boxxy/model';
import { brandSchemas } from '@boxxy/model';
import invariant from 'tiny-invariant';
import { buildAttemptChange } from '../attempts/build-attempt-change.ts';
import { isSameGuard } from '../attempts/is-same-guard.ts';
import type { MoveResult } from '../attempts/types.ts';
import { buildKeepWrites } from '../sessions/build-keep-writes.ts';
import { buildCapacityRefusalWrites } from './build-capacity-refusal-writes.ts';
import { buildSettlePlans } from './build-settle-plans.ts';
import { pickSettlement } from './pick-settlement.ts';
import type { SettleAttemptInput } from './types.ts';

// Settles one attempt, with the writes of its effects, in one change and one lock. No step
// throws on stored data, so only a store error leaves it. When the item holds after the settle,
// the same lock writes the notice row. A settle decided on an older row refuses, with no write.
export function settleAttempt(input: SettleAttemptInput): Promise<MoveResult> {
  return input.store.exclusive(async (tx) => {
    invariant(
      input.refusal !== undefined ||
        (input.forced !== 'spawn-refused' && input.forced !== 'host-unavailable'),
      `a ${input.forced} settle carries the refusal: ${input.attempt}`,
    );

    const attempt = await tx.readAttempt(input.attempt);

    // a refusal for capacity deletes its attempt, so a second refusal of the same claim finds none
    if (attempt === null && input.forced === 'no-capacity') {
      return { kind: 'refused', reason: 'attempt-removed' };
    }

    invariant(attempt !== null, `the settle names a stored attempt: ${input.attempt}`);

    if (input.seen !== undefined && !isSameGuard(input.seen, attempt)) {
      return { kind: 'refused', reason: 'guard-mismatch' };
    }

    const detail = await tx.readItemDetail(attempt.item, input.now, input.rules);

    invariant(detail !== null, `an attempt's item is stored: ${attempt.item}`);

    const item = detail.item;

    const settlement = pickSettlement({
      attempt,
      item,
      rules: input.rules,
      repos: new Set(input.spawn.repos.keys()),
      forced: input.forced,
      now: input.now,
    });

    // the kinds filed in each repo, which is the item's own unless the open item names another
    const filedKinds = new Map<RepoName, Set<ItemKindName>>();

    for (const effect of settlement.effects) {
      if (effect.kind === 'file-item') {
        const repo = effect.item.repo ?? item.repo;

        filedKinds.set(repo, (filedKinds.get(repo) ?? new Set()).add(effect.item.kind));
      }
    }

    const blocksType = brandSchemas.relationTypeName.parse('blocks');

    const addsBlocks = settlement.effects.some(
      (effect) =>
        effect.kind === 'add-relation' &&
        ('link' in effect ? effect.link.type : effect.relation.type) === blocksType,
    );

    const settled = buildSettlePlans({
      effects: settlement.effects,
      ctx: {
        attempt,
        item,
        rules: input.rules,
        relations: detail.relations.filter(
          (relation) => relation.source === item.id || relation.target === item.id,
        ),
        blocks: addsBlocks ? await tx.listLiveRelations(blocksType) : [],
        pullRequests: detail.pullRequests,
        actor: input.actor,
        now: input.now,
        newId: input.newId,
      },
      openItems: await listOpenItemsByRepo(tx, filedKinds, input),
      held: isHoldEdge(input.rules, item, attempt, settlement.outcome),
    });

    const built = buildAttemptChange({
      attempt,
      event: {
        kind: 'settled',
        state: settlement.state,
        failure: settlement.failure,
        outcome: settlement.outcome,
        returnedOutcome: settlement.returnedOutcome,
        sessionStopped: input.sessionStopped,
        refusal: input.refusal ?? null,
        frictionDropped: settlement.frictionDropped,
        criteria: settled.criteria,
        matched: settled.matched,
        skippedEffects: settled.skippedEffects,
      },
      actor: input.actor,
      now: input.now,
      newId: input.newId,
    });

    if (built.kind === 'not-allowed') {
      return { kind: 'not-allowed' };
    }

    const change: StoreChange = {
      ...built.change,
      writes: [
        ...built.change.writes,
        ...(input.forced === 'no-capacity'
          ? buildCapacityRefusalWrites({
              attempt,
              id: brandSchemas.capacityRefusalId.parse(input.newId()),
              refusal: input.refusal ?? null,
              now: input.now,
            })
          : []),
        ...(settlement.state === 'succeeded' && input.sessionStopped
          ? buildKeepWrites({ attempt, item, rules: input.rules, now: input.now })
          : []),
        ...settled.plans.flatMap((plan) => (plan.kind === 'apply' ? plan.writes : [])),
      ],
      facts: [
        ...built.change.facts,
        ...settled.plans.flatMap((plan) => (plan.kind === 'apply' ? plan.facts : [])),
      ],
    };

    const result = await tx.applyChange(change);

    if (result.kind !== 'applied') {
      return { kind: 'refused', reason: result.kind };
    }

    await writeHoldNotice(tx, attempt, input.rules, input.now);

    await writeNotifyNotice(tx, {
      attempt,
      item,
      rules: input.rules,
      now: input.now,
      outcome: settlement.outcome,
    });

    return result;
  });
}

// The open items of each repo a settle files in, of the kinds filed there, for the dedupe.
async function listOpenItemsByRepo(
  tx: StoreTx,
  filedKinds: ReadonlyMap<RepoName, ReadonlySet<ItemKindName>>,
  input: SettleAttemptInput,
): Promise<ItemView[]> {
  const found: ItemView[] = [];

  for (const [repo, kinds] of filedKinds) {
    found.push(...(await tx.listOpenItems(repo, [...kinds], input.now, input.rules)));
  }

  return found;
}

// The one place where settle reads an edge; it stores no position.
function isHoldEdge(
  rules: LoadedRules,
  item: ItemView,
  attempt: AttemptRow,
  outcome: OutcomeName | EngineOutcome,
): boolean {
  const step = rules.kinds
    .get(item.kind)
    ?.pipeline.steps.find((candidate) => candidate.phase === attempt.phase);

  const edge = step?.on[outcome];

  return typeof edge === 'object' && 'hold' in edge;
}

async function writeHoldNotice(
  tx: StoreTx,
  attempt: AttemptRow,
  rules: LoadedRules,
  now: Instant,
): Promise<void> {
  const after = await tx.readItem(attempt.item, now, rules);

  if (after?.position.kind !== 'hold') {
    return;
  }

  // the store numbers each notice, so the ID here is replaced
  await tx.applyChange({
    at: now,
    writes: [
      {
        op: 'insert',
        table: 'notices',
        row: {
          id: 1,
          kind: 'hold',
          item: attempt.item,
          reason: after.position.reason,
          pause: null,
          at: now,
          tries: 0,
          sentAt: null,
          keySeq: 0,
          keyTries: 0,
          nextTryAt: now,
        },
      },
    ],
    facts: [],
  });
}

interface NotifyNoticeInput {
  readonly attempt: AttemptRow;
  readonly item: ItemView;
  readonly rules: LoadedRules;
  readonly now: Instant;
  readonly outcome: OutcomeName | EngineOutcome;
}

// An edge with `notify: true` tells the owner at settle and holds nothing. A hold edge already
// writes its hold notice, so it gets no second one.
async function writeNotifyNotice(tx: StoreTx, input: NotifyNoticeInput): Promise<void> {
  const step = input.rules.kinds
    .get(input.item.kind)
    ?.pipeline.steps.find((candidate) => candidate.phase === input.attempt.phase);

  const edge = step?.on[input.outcome];

  if (typeof edge !== 'object' || edge.notify !== true) {
    return;
  }

  const after = await tx.readItem(input.attempt.item, input.now, input.rules);

  if (after === null || after.position.kind === 'hold') {
    return;
  }

  // the store numbers each notice, so the ID here is replaced
  await tx.applyChange({
    at: input.now,
    writes: [
      {
        op: 'insert',
        table: 'notices',
        row: {
          id: 1,
          kind: 'notify',
          item: input.attempt.item,
          phase: input.attempt.phase,
          reason: `the step closed out ${input.outcome}`,
          pause: null,
          at: input.now,
          tries: 0,
          sentAt: null,
          keySeq: 0,
          keyTries: 0,
          nextTryAt: input.now,
        },
      },
    ],
    facts: [],
  });
}
