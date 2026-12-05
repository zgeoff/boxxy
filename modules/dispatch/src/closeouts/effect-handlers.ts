import { buildCriteria } from '@boxxy/closeout';
import type {
  AnyNewFact,
  InsertRow,
  ItemId,
  ItemRow,
  LinkEnd,
  OpenItemLink,
  RelationRow,
  RelationTypeName,
  RowWrite,
} from '@boxxy/model';
import { brandSchemas, getDesignMode, getRelationEnds, hasRelationPath } from '@boxxy/model';
import invariant from 'tiny-invariant';
import { buildStateFact } from '../pull-requests/build-state-fact.ts';
import type { EffectContext, EffectHandlers, EffectPlan } from './types.ts';

// The plan of each kind of effect. Pure: each handler reads only its context, and refuses with
// `skip` rather than throw, so a settle never fails on stored data.
export const effectHandlers: EffectHandlers = {
  'file-item': (effect, ctx) => {
    const kind = effect.item.kind;

    if (!ctx.rules.kinds.has(kind)) {
      return { kind: 'skip', effect, reason: `the rules have no kind ${kind}` };
    }

    const row: InsertRow<'items'> = {
      id: brandSchemas.itemId.parse(ctx.newId()),
      kind,
      repo: effect.item.repo ?? ctx.item.repo,
      title: effect.item.title,
      outcome: effect.item.body,
      body: '',
      acceptance: buildCriteria(effect.item.acceptance ?? []),
      fields: effect.item.security === true ? { security: true } : {},
      labels: [],
      foundInAttempt: ctx.attempt.id,
      filedBy: ctx.actor,
      filedAt: ctx.now,
      closedAt: null,
      closeReason: null,
      keptSession: null,
    };

    const { keptSession: _keptSession, ...filed } = row;

    return {
      kind: 'apply',
      effect,
      writes: [{ op: 'insert', table: 'items', row }],
      facts: [buildItemFact(ctx, row.id, { type: 'boxxy.item.filed', payload: filed })],
    };
  },
  'close-item': (effect, ctx) => {
    const closed = findClosedReason(ctx);

    if (closed !== null) {
      return { kind: 'skip', effect, reason: closed };
    }

    // a relation that is live already, such as one an earlier effect adds, is not added again
    const relation =
      effect.of === null
        ? null
        : buildRelationPlan(ctx, 'duplicate-of', { source: ctx.item.id, target: effect.of });

    const duplicateOf = typeof relation === 'string' ? null : relation;

    return {
      kind: 'apply',
      effect,
      skipped: typeof relation === 'string' ? [{ effect: 'add-relation', reason: relation }] : [],
      writes: [
        ...(duplicateOf?.writes ?? []),
        buildItemUpdate(ctx, { closedAt: ctx.now, closeReason: effect.reason }),
      ],
      facts: [
        ...(duplicateOf?.facts ?? []),
        buildItemFact(ctx, ctx.item.id, {
          type: 'boxxy.item.closed',
          payload: { reason: effect.reason, byAttempt: ctx.attempt.id, ended: [] },
        }),
      ],
    };
  },
  'add-relation': (effect, ctx) => {
    const closed = findClosedReason(ctx);

    if (closed !== null) {
      return { kind: 'skip', effect, reason: closed };
    }

    const ends =
      'link' in effect
        ? resolveLinkEnds(effect.link, ctx)
        : getRelationEnds(effect.relation, ctx.item.id);

    if (typeof ends === 'string') {
      return { kind: 'skip', effect, reason: ends };
    }

    const type = 'link' in effect ? effect.link.type : effect.relation.type;
    const plan = buildRelationPlan(ctx, type, ends);

    return typeof plan === 'string'
      ? { kind: 'skip', effect, reason: plan }
      : { kind: 'apply', effect, ...plan };
  },
  'set-kind': (effect, ctx) => {
    const closed = findClosedReason(ctx);

    if (closed !== null) {
      return { kind: 'skip', effect, reason: closed };
    }

    if (!ctx.rules.kinds.has(effect.itemKind)) {
      return { kind: 'skip', effect, reason: `the rules have no kind ${effect.itemKind}` };
    }

    return buildEditPlan(effect, ctx, { kind: effect.itemKind });
  },
  'set-field': (effect, ctx) => {
    const closed = findClosedReason(ctx);

    if (closed !== null) {
      return { kind: 'skip', effect, reason: closed };
    }

    // the close-out check ran before the owner may have raised the item to an attended design
    if (effect.value === 'agent' && getDesignMode(ctx.item.fields) === 'attended') {
      return { kind: 'skip', effect, reason: 'the owner set an attended design' };
    }

    return buildEditPlan(effect, ctx, {
      fields: { ...ctx.item.fields, [effect.field]: effect.value },
    });
  },
  'set-acceptance': (effect, ctx) => {
    const closed = findClosedReason(ctx);

    if (closed !== null) {
      return { kind: 'skip', effect, reason: closed };
    }

    return buildEditPlan(effect, ctx, { acceptance: effect.criteria });
  },
  'set-body': (effect, ctx) => {
    const closed = findClosedReason(ctx);

    if (closed !== null) {
      return { kind: 'skip', effect, reason: closed };
    }

    return buildEditPlan(effect, ctx, { body: effect.body });
  },

  // The pull request watch may have recorded the merge first. The row's state lets only the first
  // writer through, and a skip keeps the settle from failing on the update's guard.
  'record-merge': (effect, ctx) => {
    const row = ctx.pullRequests.find(
      (candidate) =>
        candidate.repo === effect.pullRequest.repo &&
        candidate.number === effect.pullRequest.number,
    );

    if (row === undefined) {
      return { kind: 'skip', effect, reason: 'the item has no row of the pull request' };
    }

    if (row.state !== 'open') {
      return { kind: 'skip', effect, reason: `the pull request row is ${row.state} already` };
    }

    // the merge fact needs the commit; the watch keeps an open row and records it once GitHub
    // gives one
    if (effect.mergeCommit === null) {
      return { kind: 'skip', effect, reason: 'the forge gave no merge commit yet' };
    }

    const set = {
      state: 'merged',
      mergedAt: ctx.now,
      mergeCommit: effect.mergeCommit,
      checkedAt: ctx.now,
    } as const;

    const fact = buildStateFact({
      row: { ...row, ...set },
      item: ctx.item.id,
      actor: ctx.actor,
      id: brandSchemas.factId.parse(ctx.newId()),
    });

    invariant(fact !== null, 'a merged row with its merge commit has a merge fact');

    return {
      kind: 'apply',
      effect,
      writes: [
        {
          op: 'update',
          table: 'pull_requests',
          key: { repo: row.repo, number: row.number },
          expect: { state: 'open' },
          set,
        },
      ],
      facts: [fact],
    };
  },

  // a fact about the attempt only, so it records on a closed item too
  'record-proposal': (effect, ctx) => ({
    kind: 'apply',
    effect,
    writes: [],
    facts: [
      buildItemFact(ctx, ctx.item.id, {
        type: 'boxxy.proposal.recorded',
        payload: { attempt: ctx.attempt.id, ...effect.friction },
      }),
    ],
  }),
};

type FactBody = {
  [T in AnyNewFact['type']]: Pick<Extract<AnyNewFact, { type: T }>, 'type' | 'payload'>;
}[AnyNewFact['type']];

function buildItemFact(ctx: EffectContext, item: ItemId, body: FactBody): AnyNewFact {
  const fact: AnyNewFact = {
    ...body,
    id: brandSchemas.factId.parse(ctx.newId()),
    entity: `boxxy:item:${item}`,
    actor: ctx.actor,
  };

  return fact;
}

function findClosedReason(ctx: EffectContext): string | null {
  return ctx.item.closedAt === null ? null : 'the item is closed';
}

interface Ends {
  readonly source: ItemId;
  readonly target: ItemId;
}

function buildRelationPlan(
  ctx: EffectContext,
  typeName: string,
  ends: Ends,
): Pick<Extract<EffectPlan, { kind: 'apply' }>, 'writes' | 'facts'> | string {
  const type = ctx.rules.relationTypes.get(brandSchemas.relationTypeName.parse(typeName))?.name;

  if (type === undefined) {
    return `the rules have no relation type ${typeName}`;
  }

  if (ends.source === ends.target) {
    return 'an item has no relation to itself';
  }

  if (isLive([...ctx.relations, ...ctx.blocks], ends, type)) {
    return 'the relation is live already';
  }

  // a loop of `blocks` relations holds each of its items for good
  if (type === 'blocks' && hasRelationPath(ctx.blocks, ends.target, ends.source)) {
    return 'the relation would close a loop of blocks relations';
  }

  const row: RelationRow = {
    source: ends.source,
    target: ends.target,
    type,
    addedBy: ctx.actor,
    addedAt: ctx.now,
    removedAt: null,
  };

  return {
    writes: [{ op: 'insert', table: 'relations', row }],
    facts: [
      buildItemFact(ctx, ctx.item.id, {
        type: 'boxxy.relation.added',
        payload: { source: row.source, target: row.target, type },
      }),
    ],
  };
}

function isLive(relations: readonly RelationRow[], ends: Ends, type: RelationTypeName): boolean {
  return relations.some(
    (relation) =>
      relation.source === ends.source &&
      relation.target === ends.target &&
      relation.type === type &&
      relation.removedAt === null,
  );
}

// Every update of the item expects it open, so a close of the same change goes last.
function buildItemUpdate(ctx: EffectContext, set: Partial<ItemRow>): RowWrite {
  return {
    op: 'update',
    table: 'items',
    key: { id: ctx.item.id },
    expect: { closedAt: null },
    set,
  };
}

// The IDs of a link's ends, or why one has none, such as an open item that the settle skipped.
function resolveLinkEnds(link: OpenItemLink, ctx: EffectContext): Ends | string {
  const source = findLinkEndId(link.from, ctx);
  const target = findLinkEndId(link.to, ctx);

  if (source === null || target === null) {
    const missing = [link.from, link.to].flatMap((end) =>
      end.kind === 'open-item' && !ctx.filed.has(end.key) ? [end.key] : [],
    );

    return `the open item ${missing.join(' and ')} filed nothing`;
  }

  return { source, target };
}

function findLinkEndId(end: LinkEnd, ctx: EffectContext): ItemId | null {
  return end.kind === 'item' ? ctx.item.id : (ctx.filed.get(end.key) ?? null);
}

function buildEditPlan(
  effect: Extract<EffectPlan, { kind: 'apply' }>['effect'],
  ctx: EffectContext,
  set: Pick<Partial<ItemRow>, 'kind' | 'fields' | 'acceptance' | 'body'>,
): EffectPlan {
  return {
    kind: 'apply',
    effect,
    writes: [buildItemUpdate(ctx, set)],
    facts: [
      buildItemFact(ctx, ctx.item.id, {
        type: 'boxxy.item.edited',
        payload: { ...set, byAttempt: ctx.attempt.id },
      }),
    ],
  };
}
