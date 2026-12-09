import type { ScheduleTrigger } from '../types.ts';

interface ScheduleOptions {
  readonly timezone: string;
}

export function schedule(cron: string, options: ScheduleOptions): ScheduleTrigger {
  return { kind: 'schedule', cron, timezone: options.timezone };
}
