import type { ProcedureInfo } from './types.ts';

// Each procedure by its dotted name, the name middleware matches on, such as `item.send`.
export const procedures = {
  build: { effect: 'read', localOnly: true },
  check: { effect: 'read', localOnly: true },
  'history.pull': { effect: 'read', localOnly: false },
  'deployment.plan': { effect: 'read', localOnly: false },
  'draft.put': { effect: 'write', localOnly: false },
  'draft.list': { effect: 'read', localOnly: false },
  'try.file': { effect: 'write', localOnly: false },
  'try.get': { effect: 'read', localOnly: false },
  'item.file': { effect: 'write', localOnly: false },
  'item.send': { effect: 'write', localOnly: false },
  'item.get': { effect: 'read', localOnly: false },
  'item.list': { effect: 'read', localOnly: false },
  'item.edit': { effect: 'write', localOnly: false },
  'item.close': { effect: 'write', localOnly: false },
  'item.why': { effect: 'read', localOnly: false },
  'item.types': { effect: 'read', localOnly: false },
  'item.watch': { effect: 'read', localOnly: false },
  'run.retry': { effect: 'write', localOnly: false },
  'run.cancel': { effect: 'write', localOnly: false },
  'versions.put': { effect: 'write', localOnly: false },
  'auth.passkey.enroll': { effect: 'write', localOnly: false },
  'auth.client.add': { effect: 'write', localOnly: false },
  'auth.client.list': { effect: 'read', localOnly: false },
  'auth.client.remove': { effect: 'write', localOnly: false },
  'auth.grant.list': { effect: 'read', localOnly: false },
  'auth.grant.remove': { effect: 'write', localOnly: false },
} as const satisfies Readonly<Record<string, ProcedureInfo>>;

export type ProcedureName = keyof typeof procedures;
