import { z } from 'zod';

const maxNameLength = 64;
const maxBaseLength = 256;
const nameSchema = z.string().min(1).max(maxNameLength);

// A patch ID, or 'empty' for a diff with no file. A patch ID is a SHA-1 or a SHA-256 hash in hex.
const fingerprintSchema = z.union([
  z.literal('empty'),
  z.string().regex(/^[0-9a-f]{40}(?:[0-9a-f]{24})?$/u),
]);

// What the verdict's run drove: `local` is a launch target, `deployed` is an attach target at a
// known commit, and `unpinned` is an attach target that cannot say which commit it runs.
const pinSchema = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('local') }),
  z.strictObject({
    kind: z.literal('deployed'),
    revision: z.string().regex(/^[0-9a-f]{40}(?:[0-9a-f]{24})?$/u),
  }),
  z.strictObject({ kind: z.literal('unpinned') }),
]);

// A claim is one feature's verdict, with its evidence list as a digest and a count.
const claimSchema = z.strictObject({
  feature: nameSchema,
  fingerprint: fingerprintSchema,
  featureFingerprint: fingerprintSchema,
  run: z.string().max(32),
  at: z.iso.datetime(),
  target: z.strictObject({ name: nameSchema, evidence: z.enum(['upload', 'local']) }),
  pin: pinSchema,
  evidenceDigest: z.string().regex(/^[0-9a-f]{64}$/u),
  evidenceCount: z.number().int().nonnegative(),
});

// The version 2 data comment that a wringer with a gate, any release before 0.6.0, writes into a
// pull request body with `bun verify publish`. Later releases write no data comment, so the schema
// lives here.
export const reportCommentSchema = z.strictObject({
  version: z.literal(2),
  registry: nameSchema,
  base: z.string().max(maxBaseLength),
  fingerprint: fingerprintSchema,
  claims: z.array(claimSchema).refine(hasUniqueFeatures, 'two claims name one feature'),
});

export type ReportComment = z.infer<typeof reportCommentSchema>;

function hasUniqueFeatures(claims: readonly { readonly feature: string }[]): boolean {
  return new Set(claims.map((claim) => claim.feature)).size === claims.length;
}
