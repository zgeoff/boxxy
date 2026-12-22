// A thrown value with no string form, such as an object with no prototype or an error whose message
// throws, still gives a reason, so its attempt fails instead of reading as going for ever.
export function describeThrown(error: unknown): string {
  try {
    // code can set an error's `message` to any value, and a reading's reason is text
    const text: unknown = Error.isError(error) ? error.message : error;

    return String(text);
  } catch {
    return 'a thrown value with no string form';
  }
}
