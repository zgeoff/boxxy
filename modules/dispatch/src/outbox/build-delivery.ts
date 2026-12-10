import type { Delivery } from '@boxxy/kit/server';
import invariant from 'tiny-invariant';
import { match } from 'ts-pattern';
import type { BindableFact, DeliveryBinding } from './types.ts';

export function buildDelivery(fact: BindableFact, binding: DeliveryBinding): Delivery {
  return match(fact)
    .returnType<Delivery>()
    .with({ type: 'report.sent' }, (sent) => {
      invariant(sent.item !== null, `the report.sent fact ${sent.sequence} names no item`);

      return {
        kind: 'report',
        sequence: sent.sequence,
        item: sent.item,
        itemType: binding.itemType,
        key: sent.key,
        report: sent.report,
        value: sent.value,
      };
    })
    .with({ type: 'item.held' }, { type: 'item.ended' }, (own) => ({ kind: 'fact', fact: own }))
    .exhaustive();
}
