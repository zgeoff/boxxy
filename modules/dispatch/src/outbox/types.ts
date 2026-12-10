import type { ItemEnded, ItemHeld, ReportSent } from '@boxxy/model';

// the facts a flow can bind to a reporter
export type BindableFact = ReportSent | ItemHeld | ItemEnded;

// a flow's binding of a fact to one reporter, in the version the item runs on
export interface DeliveryBinding {
  readonly itemType: string;

  // the binding's settings, which the reporter parses
  readonly settings: unknown;
}
