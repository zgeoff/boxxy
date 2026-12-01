import { expect, test } from 'bun:test';
import { parseCriterionDraft, parseCriterionFlag } from './parse-criterion-flag.ts';

test('it reads plain text as a new criterion', () => {
  expect(parseCriterionFlag('The theme follows the system.')).toStrictEqual({
    text: 'The theme follows the system.',
  });
});

test('it reads [id] and text as a criterion to keep', () => {
  expect(parseCriterionFlag('[c-3] The theme follows the system.')).toStrictEqual({
    id: 'c-3',
    text: 'The theme follows the system.',
  });
});

test('it reads a bracket in the middle of the text as part of a new criterion', () => {
  expect(parseCriterionFlag('Handles [x] marks')).toStrictEqual({ text: 'Handles [x] marks' });
});

test('it reads leading #tag words as the tags of a new criterion', () => {
  expect(parseCriterionFlag('#prod #slow The page loads.')).toStrictEqual({
    text: 'The page loads.',
    tags: ['prod', 'slow'],
  });
});

test('it reads the tags after the id of a criterion to keep', () => {
  expect(parseCriterionFlag('[c-3] #prod The page loads.')).toStrictEqual({
    id: 'c-3',
    text: 'The page loads.',
    tags: ['prod'],
  });
});

test('it reads a hash that starts no tag word as text', () => {
  expect(parseCriterionFlag('#1 priority is met')).toStrictEqual({ text: '#1 priority is met' });
});

test('#parseCriterionDraft reads a line with no tag as plain text', () => {
  expect(parseCriterionDraft('The page loads.')).toStrictEqual({ text: 'The page loads.' });
});

test('it reads a leading {check: name} as the CI check that proves the line', () => {
  expect(parseCriterionFlag('{check: ci / vm-boot} #slow The VM boots.')).toStrictEqual({
    text: 'The VM boots.',
    tags: ['slow'],
    check: 'ci / vm-boot',
  });
});

test('it reads the check after the id of a criterion to keep', () => {
  expect(parseCriterionFlag('[a2] {check: ci / vm-boot} The VM boots.')).toStrictEqual({
    id: 'a2',
    text: 'The VM boots.',
    check: 'ci / vm-boot',
  });
});
