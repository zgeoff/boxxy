import { expect, test } from 'bun:test';
import { pickStartRefusal } from './pick-start-refusal.ts';

test.each([
  { case: 'a run in scope', step: 'verify', repo: 'acme/widgets', skills: [], refusal: null },
  {
    case: 'a step the agent does not list',
    step: 'build',
    repo: 'acme/widgets',
    skills: [],
    refusal: 'agent out of scope',
  },
  {
    case: 'a repo the agent does not list',
    step: 'verify',
    repo: 'acme/gadgets',
    skills: [],
    refusal: 'agent out of scope',
  },
  {
    case: 'a run with no repo on an agent that lists repos',
    step: 'verify',
    repo: null,
    skills: [],
    refusal: 'agent out of scope',
  },
  {
    case: 'skills with no skills source',
    step: 'verify',
    repo: 'acme/widgets',
    skills: ['review'],
    refusal: "the recipe names skills, and the deployment's settings name no skills source",
  },
  {
    case: 'a repo that climbs out of its owner',
    step: 'verify',
    repo: 'acme/..',
    skills: [],
    refusal: 'the repo acme/.. is not an owner/name pair',
  },
  {
    case: 'a skill name that climbs out of the skills folder',
    step: 'verify',
    repo: 'acme/widgets',
    skills: ['../secrets'],
    refusal: 'the skill ../secrets is not a folder name',
  },
])('it judges $case', (row) => {
  const agent = {
    env: { PROD_TOKEN: 'invented-token' },
    tools: ['Read'],
    steps: ['verify'],
    repos: ['acme/widgets'],
  };

  expect(
    pickStartRefusal({
      agentName: 'live-check',
      agent,
      step: row.step,
      repo: row.repo,
      tools: ['Read'],
      requireListed: [],
      skills: row.skills,
      hasSkillsSource: row.skills.includes('../secrets'),
    }),
  ).toBe(row.refusal);
});

test.each([
  {
    case: 'tools the agent entry no longer allows',
    tools: ['Read', 'Edit'],
    requireListed: [],
    refusal: 'agent out of scope',
  },
  {
    case: 'a step that now needs a listed agent',
    tools: ['Read'],
    requireListed: ['review'],
    refusal: 'agent out of scope',
  },
  { case: 'a run within the current entry', tools: ['Read'], requireListed: [], refusal: null },
])('it judges $case against the configuration at the start', (row) => {
  const agent = { env: { ANTHROPIC_API_KEY: 'sk-invented-key' }, tools: ['Read'] };

  expect(
    pickStartRefusal({
      agentName: 'builder',
      agent,
      step: 'review',
      repo: 'acme/widgets',
      tools: row.tools,
      requireListed: row.requireListed,
      skills: [],
      hasSkillsSource: false,
    }),
  ).toBe(row.refusal);
});

test('it refuses a run whose agent left the server install after the claim', () => {
  expect(
    pickStartRefusal({
      agentName: 'live-check',
      agent: undefined,
      step: 'verify',
      repo: 'acme/widgets',
      tools: ['Read'],
      requireListed: [],
      skills: [],
      hasSkillsSource: false,
    }),
  ).toBe('the server install has no agent named live-check');
});
