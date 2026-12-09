// A thrown value with no string form, such as an object with no prototype or an error whose message
// throws, still gives a message, so the flow settles as `threw` instead of staying pending.
export function describeThrown(error: unknown): string {
  try {
    return error instanceof Error ? error.message : String(error);
  } catch {
    return 'a thrown value with no string form';
  }
}
