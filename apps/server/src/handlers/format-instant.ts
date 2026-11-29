import type { Instant } from '@boxxy/model';

// Every time on the wire takes this form, so the tools and the CLI print one format.
export function formatInstant(instant: Instant): string {
  return new Date(instant).toISOString();
}
