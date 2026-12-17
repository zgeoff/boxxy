// A thrown value with no string form, such as an object with no prototype or an error whose message
// throws, still gives a message, so the code that caught it can settle or log it and go on.
export function describeThrown(error: unknown): string {
  try {
    // `instanceof` misses an error from the evaluator's own context, which has its own `Error`
    // an error's `message` can be set to any value, and a fault stores it as text
    return Error.isError(error) ? String(error.message) : String(error);
  } catch {
    return 'a thrown value with no string form';
  }
}
