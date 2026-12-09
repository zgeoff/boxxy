const FNV_OFFSET_BASIS = 0x81_1c_9d_c5;
const FNV_PRIME = 0x01_00_01_93;

// FNV-1a over the key's UTF-8 bytes, so every evaluator gives the same number for the same key
export function hashKey(key: string): number {
  let hash = FNV_OFFSET_BASIS;

  for (const byte of new TextEncoder().encode(key)) {
    hash = Math.imul(hash ^ byte, FNV_PRIME);
  }

  return hash >>> 0;
}
