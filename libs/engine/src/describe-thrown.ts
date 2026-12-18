// A thrown value with no string form, such as an object with no prototype or an error whose message
// throws, still gives a message, so the code that caught it can settle or log it and go on.
export function describeThrown(error: unknown): string {
  try {
    // `instanceof` misses an error from the evaluator's own context, which has its own `Error`
    if (!Error.isError(error)) {
      return String(error);
    }

    // a flow can set an error's `message` to any value, and a fault stores it as text
    const message: unknown = error.message;

    return String(message);
  } catch {
    return 'a thrown value with no string form';
  }
}
