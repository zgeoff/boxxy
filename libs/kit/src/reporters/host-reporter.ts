import type { z } from 'zod';
import type { Reporter } from '../types.ts';
import type { Delivery, DeliveryAnswer, ReporterPort } from './types.ts';

export interface ReporterContext<Settings extends z.ZodObject> {
  // the flow's binding settings, as the reporter's schema parses them
  readonly settings: z.output<Settings>;
}

export function hostReporter<Settings extends z.ZodObject>(
  reporter: Reporter<string, Settings>,
  deliver: (delivery: Delivery, context: ReporterContext<Settings>) => Promise<DeliveryAnswer>,
): ReporterPort {
  return {
    reporter,
    deliver: (delivery, settings) =>
      deliver(delivery, { settings: reporter.settings.parse(settings) }),
  };
}
