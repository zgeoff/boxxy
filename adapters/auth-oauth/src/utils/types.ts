import type { Clock } from '@zgeoff/std';
import type { grantScopes } from './grant-scopes.ts';

// What the door reads and schedules: the time, and a callback to run once after a delay.
export type AuthClock = Pick<Clock, 'now' | 'schedule'>;

export type GrantScope = (typeof grantScopes)[number];
