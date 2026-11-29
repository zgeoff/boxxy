import { expect, test } from 'bun:test';
import { brandSchemas } from '@boxxy/model';
import { formatInstant } from './format-instant.ts';

test('#formatInstant writes an instant as an ISO 8601 string in UTC', () => {
  expect(formatInstant(brandSchemas.instant.parse(1_795_914_720_000))).toBe(
    '2026-11-29T01:12:00.000Z',
  );
});
