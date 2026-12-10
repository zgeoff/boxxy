import { expect, test } from 'bun:test';
import { pickRecipeRefusal } from './pick-recipe-refusal.ts';

test.each([
  {
    case: 'a recipe within its agent',
    step: 'build',
    agent: 'builder',
    tools: ['Read', 'Edit'],
    refusal: null,
  },
  {
    case: "a tool outside its agent's tools",
    step: 'build',
    agent: 'builder',
    tools: ['Read', 'Bash'],
    refusal: "the tool Bash is outside agent builder's tools",
  },
  {
    case: 'the tool that waits on a person',
    step: 'build',
    agent: 'asker',
    tools: ['Read', 'AskUserQuestion'],
    refusal:
      'the tool AskUserQuestion waits on a person mid-run; declare an outcome for that instead',
  },
  {
    case: 'a step its agent with a credential does not list',
    step: 'build',
    agent: 'live-check',
    tools: ['Read'],
    refusal: 'agent live-check may run only the steps verify',
  },
  {
    case: 'a step that needs a listed agent, on an agent that lists none',
    step: 'review',
    agent: 'builder',
    tools: ['Read'],
    refusal: 'the step review needs an agent that lists it, and builder lists none',
  },
  {
    case: 'an agent the server install lacks',
    step: 'build',
    agent: 'writer',
    tools: ['Read'],
    refusal: 'the server install has no agent named writer',
  },
])('it judges $case', (row) => {
  const config = {
    root: '/tmp/boxxy-test/work',
    agents: {
      builder: { env: {}, tools: ['Read', 'Edit', 'Write'] },
      asker: { env: {}, tools: ['Read', 'AskUserQuestion'] },
      'live-check': { env: { PROD_TOKEN: 'invented-token' }, tools: ['Read'], steps: ['verify'] },
    },
    requireListed: ['review'],
  };

  const recipe = {
    step: row.step,
    worker: 'agent-session',
    settings: {
      agent: row.agent,
      model: 'claude-sonnet-4-5',
      effort: 'high',
      prompt: 'prompts/build.md',
      tools: row.tools,
      skills: [],
    },
  };

  expect(pickRecipeRefusal(config, recipe)).toBe(row.refusal);
});

test("it leaves a recipe on another plug-in's worker alone", () => {
  const config = { root: '/tmp/boxxy-test/work', agents: {} };

  expect(pickRecipeRefusal(config, { step: 'merge', worker: 'fn', settings: {} })).toBeNull();
});
