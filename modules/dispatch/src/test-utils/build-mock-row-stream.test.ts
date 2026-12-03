import { expect, test } from 'bun:test';
import { buildMockRowStream } from './build-mock-row-stream.ts';

test('#buildMockRowStream yields each row in order, then ends', async () => {
  const rows = [
    { role: 'user', text: 'plant the beans', tools: [], at: 100 },
    { role: 'assistant', text: 'planted', tools: [], at: 200 },
  ] as const;

  const received = await Array.fromAsync(buildMockRowStream(rows));

  expect(received).toStrictEqual([...rows]);
});

test('#buildMockRowStream fails with the error after the last row', () => {
  const rows = [{ role: 'user', text: 'water the beds', tools: [], at: 100 }] as const;
  const stream = buildMockRowStream(rows, new Error('drought'));

  expect(Array.fromAsync(stream)).rejects.toThrow('drought');
});
