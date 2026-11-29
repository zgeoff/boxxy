import type { Instant } from '@boxxy/model';

// An instant as an ISO 8601 string in UTC, the form of every time on the wire.
export function formatInstant(instant: Instant): string {
  return new Date(instant).toISOString();
}
