import { expect, test } from 'bun:test';
import { buildHistory, evaluate } from '@boxxy/testing';
import { essayFlow } from './essay-flow.ts';

test('it outlines a new essay first', async () => {
  const item = {
    key: 'essay-1',
    type: 'essay',
    title: 'Tides',
    body: '',
    fields: { topic: 'Tides', words: 800 },
  };

  const evaluation = await evaluate({ flow: essayFlow, item, history: buildHistory(essayFlow) });

  expect(evaluation).toStrictEqual({
    intents: [
      {
        kind: 'start',
        key: 'outline/1',
        step: 'outline',
        recipe: 'outline-v1',
        state: 'wanted',
        input: { topic: 'Tides', words: 800 },
        continues: null,
        fields: {},
      },
    ],
    verdict: { kind: 'waiting' },
    reads: ['outline/1'],
    awaits: [],
    faults: [],
  });
});

test('it holds an essay whose outline is refused, on the outline to retry', async () => {
  const item = {
    key: 'essay-2',
    type: 'essay',
    title: 'Every river',
    body: '',
    fields: { topic: 'Every river', words: 9000 },
  };

  const history = buildHistory(essayFlow).done('outline', 'outline/1', 'refused', {
    reason: 'too long',
  });

  const evaluation = await evaluate({ flow: essayFlow, item, history });

  expect(evaluation.verdict).toStrictEqual({
    kind: 'hold',
    reason: 'outline refused: too long',
    key: 'outline/1',
  });
});

test('it races a quick draft against a careful one once the outline lands', async () => {
  const item = {
    key: 'essay-3',
    type: 'essay',
    title: 'Tides',
    body: '',
    fields: { topic: 'Tides', words: 800 },
  };

  const history = buildHistory(essayFlow).done('outline', 'outline/1', 'outlined', {
    sections: ['Opening', 'Close'],
  });

  const evaluation = await evaluate({ flow: essayFlow, item, history });

  expect(evaluation.intents).toStrictEqual([
    {
      kind: 'start',
      key: 'draft/quick',
      step: 'draft',
      recipe: 'quick-draft-v1',
      state: 'wanted',
      input: { topic: 'Tides', sections: ['Opening', 'Close'] },
      continues: null,
      fields: {},
    },
    {
      kind: 'start',
      key: 'draft/careful',
      step: 'draft',
      recipe: 'careful-draft-v1',
      state: 'wanted',
      input: { topic: 'Tides', sections: ['Opening', 'Close'] },
      continues: null,
      fields: {},
    },
  ]);
});

test('it cancels the careful draft and files a proofread of the quick one when the quick one lands first', async () => {
  const item = {
    key: 'essay-4',
    type: 'essay',
    title: 'Tides',
    body: '',
    fields: { topic: 'Tides', words: 800 },
  };

  const history = buildHistory(essayFlow)
    .done('outline', 'outline/1', 'outlined', { sections: ['Opening'] })
    .going('careful', 'draft/careful')
    .done('quick', 'draft/quick', 'drafted', { text: 'quick text' });

  const evaluation = await evaluate({ flow: essayFlow, item, history });

  expect(evaluation.intents).toStrictEqual([
    {
      kind: 'start',
      key: 'draft/careful',
      step: 'draft',
      recipe: 'careful-draft-v1',
      state: 'going',
      input: { topic: 'Tides', sections: ['Opening'] },
      continues: null,
      fields: {},
    },
    { kind: 'cancel', key: 'draft/careful' },
    {
      kind: 'file',
      key: 'essay-4/proofread',
      filing: {
        key: 'essay-4/proofread',
        type: 'proofread',
        title: 'Proofread: Tides',
        fields: { text: 'quick text' },
      },
    },
  ]);
});

test('it proofreads the draft that landed first, whichever handle it came from', async () => {
  const item = {
    key: 'essay-5',
    type: 'essay',
    title: 'Tides',
    body: '',
    fields: { topic: 'Tides', words: 800 },
  };

  const history = buildHistory(essayFlow)
    .done('outline', 'outline/1', 'outlined', { sections: ['Opening'] })
    .done('careful', 'draft/careful', 'drafted', { text: 'careful text' })
    .done('quick', 'draft/quick', 'drafted', { text: 'quick text' });

  const evaluation = await evaluate({ flow: essayFlow, item, history });

  expect(evaluation.intents).toStrictEqual([
    {
      kind: 'file',
      key: 'essay-5/proofread',
      filing: {
        key: 'essay-5/proofread',
        type: 'proofread',
        title: 'Proofread: Tides',
        fields: { text: 'careful text' },
      },
    },
  ]);
});

test('it reports and ends the essay as published once its proofread item ends', async () => {
  const item = {
    key: 'essay-6',
    type: 'essay',
    title: 'Tides',
    body: '',
    fields: { topic: 'Tides', words: 800 },
  };

  const history = buildHistory(essayFlow)
    .done('outline', 'outline/1', 'outlined', { sections: ['Opening'] })
    .done('quick', 'draft/quick', 'drafted', { text: 'quick text' })
    .done('careful', 'draft/careful', 'drafted', { text: 'careful text' })
    .filedItemEnded('essay-6/proofread', 'clean');

  const evaluation = await evaluate({ flow: essayFlow, item, history });

  expect(evaluation).toStrictEqual({
    intents: [
      {
        kind: 'report',
        key: 'published/1',
        report: 'published',
        value: { text: 'quick text', proofread: 'clean' },
      },
    ],
    verdict: {
      kind: 'end',
      reason: 'published',
      value: { text: 'quick text', proofread: 'clean' },
    },
    reads: ['outline/1', 'draft/quick', 'draft/careful', 'essay-6/proofread', 'published/1'],
    awaits: [],
    faults: [],
  });
});
