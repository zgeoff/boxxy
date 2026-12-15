import { expect, test } from 'bun:test';
import { buildHistory, evaluate } from '@boxxy/testing';
import { proofreadFlow } from './proofread-flow.ts';

test('it proofreads the text it was filed with', async () => {
  const item = {
    key: 'proofread-1',
    type: 'proofread',
    title: 'Proofread: Tides',
    body: '',
    fields: { text: 'Tides' },
  };

  const evaluation = await evaluate({
    flow: proofreadFlow,
    item,
    history: buildHistory(proofreadFlow),
  });

  expect(evaluation.intents).toStrictEqual([
    {
      kind: 'start',
      key: 'proofread/1',
      step: 'proofread',
      recipe: 'proofread-v1',
      state: 'wanted',
      input: { text: 'Tides' },
      continues: null,
      fields: {},
    },
  ]);
});

test('it ends with the outcome of the proofread', async () => {
  const item = {
    key: 'proofread-2',
    type: 'proofread',
    title: 'Proofread: Tides',
    body: '',
    fields: { text: 'TODO: Tides' },
  };

  const history = buildHistory(proofreadFlow).done('proofread', 'proofread/1', 'marked', {
    notes: ['resolve TODO'],
  });

  const evaluation = await evaluate({ flow: proofreadFlow, item, history });

  expect(evaluation.verdict).toStrictEqual({
    kind: 'end',
    reason: 'marked',
    value: { notes: ['resolve TODO'] },
  });
});
