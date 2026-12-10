import type { Fact } from '@boxxy/model';
import type { AnyReporter } from '../types.ts';

export type Delivery =
  | {
      readonly kind: 'report';

      // the `report.sent` fact's sequence; a reporter drops a repeat
      readonly sequence: number;
      readonly item: string;
      readonly itemType: string;
      readonly key: string;

      // the report's name in the flow
      readonly report: string;

      // parsed by the report's schema
      readonly value: unknown;
    }
  | { readonly kind: 'fact'; readonly fact: Fact };

export type DeliveryAnswer =
  | { readonly kind: 'delivered' }
  | { readonly kind: 'retry'; readonly reason: string }
  | { readonly kind: 'refused'; readonly reason: string };

// The server's side of a reporter. `settings` are the flow's binding settings, which the reporter's
// own schema parses before its code runs.
export interface ReporterPort {
  readonly reporter: AnyReporter;
  readonly deliver: (delivery: Delivery, settings: unknown) => Promise<DeliveryAnswer>;
}
