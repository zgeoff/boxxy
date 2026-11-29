import { expect, test } from 'bun:test';
import { AtcCallError } from './mcp/atc-call-error.ts';
import { pickRefusalCause } from './pick-refusal-cause.ts';

test.each([
  ['host_unavailable', 'ram_budget_exceeded', 'capacity'],
  ['host_unavailable', 'econnrefused', 'host-unavailable'],
  ['host_unavailable', 'impd_outdated', 'host-unavailable'],
  ['host_unavailable', null, 'host-unavailable'],
  ['target_unavailable', null, 'other'],
  ['host_leased', 'ram_budget_exceeded', 'other'],
] as const)(
  '#pickRefusalCause reads the code %s with the problem %s as %s',
  (code, problem, cause) => {
    expect(pickRefusalCause(new AtcCallError(code, 'refused', problem))).toBe(cause);
  },
);
