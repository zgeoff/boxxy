import { expect, test } from 'bun:test';
import { hashKey } from './hash-key.ts';

test.each([
  ['', 0x81_1c_9d_c5],
  ['a', 0xe4_0c_29_2c],
  ['foobar', 0xbf_9c_f9_68],
])('it hashes %p to the FNV-1a 32-bit value', (key, hash) => {
  expect(hashKey(key)).toBe(hash);
});
