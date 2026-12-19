import type { BoxxyClient } from '../types.ts';
import { formatOneLine } from './format-one-line.ts';

type Verdict = Awaited<ReturnType<BoxxyClient['item']['why']>>['verdict'];

export function formatVerdict(verdict: Verdict | null): string {
  if (verdict === null) {
    return 'pending';
  }

  const reason = verdict['reason'];

  return typeof reason === 'string' ? `${verdict.kind} · ${formatOneLine(reason)}` : verdict.kind;
}
