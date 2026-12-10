// A thrown value with no string form, such as an object with no prototype or an error whose message
// throws, still gives a message, so the flow settles as `threw` instead of staying pending.
export function describeThrown(error: unknown): string {
  try {
    // `instanceof` misses an error from the evaluator's own context, which has its own `Error`
    return Error.isError(error) ? error.message : String(error);
  } catch {
    return 'a thrown value with no string form';
  }
}
