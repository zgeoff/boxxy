export function pickBearerToken(authorization: string | null): string | null {
  return /^Bearer (?<token>\S+)$/iu.exec(authorization ?? '')?.groups?.['token'] ?? null;
}
