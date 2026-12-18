import { expect, test } from 'bun:test';
import { pitchSource } from './pitch-source.ts';

test('it files an essay under the topic and the pitch', () => {
  const filings = pitchSource.file({
    at: '2026-12-19T10:00:00.000Z',
    live: [],
    payload: { pitchID: 'p1', topic: 'Tides', words: 600 },
  });

  expect(filings).toStrictEqual([
    {
      key: 'pitch/Tides/p1',
      type: 'essay',
      title: 'Essay on Tides',
      fields: { topic: 'Tides', words: 600 },
    },
  ]);
});

test('it files nothing while an essay that an earlier pitch on the topic filed is open', () => {
  const filings = pitchSource.file({
    at: '2026-12-19T10:00:00.000Z',
    live: ['pitch/Tides/p1'],
    payload: { pitchID: 'p2', topic: 'Tides', words: 600 },
  });

  expect(filings).toStrictEqual([]);
});

test('it files an essay for a topic that only another topic has open', () => {
  const filings = pitchSource.file({
    at: '2026-12-19T10:00:00.000Z',
    live: ['pitch/Moons/p1'],
    payload: { pitchID: 'p2', topic: 'Tides', words: 600 },
  });

  expect(filings).toHaveLength(1);
});
