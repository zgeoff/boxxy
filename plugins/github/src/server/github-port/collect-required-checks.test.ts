import { expect, test } from 'bun:test';
import { collectRequiredChecks } from './collect-required-checks.ts';
import { GithubError } from './github-error.ts';

test('it reads the union of the ruleset checks and the classic checks, rulesets first, each once', () => {
  const rules = [
    { type: 'deletion' },
    {
      type: 'required_status_checks',
      parameters: { required_status_checks: [{ context: 'build' }, { context: 'verify / gate' }] },
    },
  ];

  const branch = {
    protection: {
      required_status_checks: { contexts: ['verify / gate'], checks: [{ context: 'preview' }] },
    },
  };

  expect(collectRequiredChecks(rules, branch)).toStrictEqual(['build', 'verify / gate', 'preview']);
});

test('it reads no classic checks from a branch whose protection does not enforce them', () => {
  const branch = {
    protection: { required_status_checks: { enforcement_level: 'off', contexts: ['build'] } },
  };

  expect(collectRequiredChecks([], branch)).toStrictEqual([]);
});

test('it reads no checks from a branch with no rules and no protection', () => {
  expect(collectRequiredChecks([{ type: 'deletion' }], {})).toStrictEqual([]);
});

test('it throws for a required_status_checks rule of an unknown shape', () => {
  const rules = [{ type: 'required_status_checks', parameters: { checks: ['build'] } }];

  expect(() => collectRequiredChecks(rules, {})).toThrowWithMessage(
    GithubError,
    'GitHub gave an unknown required_status_checks rule',
  );
});
