export interface LostVersionInput {
  // true once the server has a live version loaded
  readonly liveLoaded: boolean;

  // true when the server has the version the attempt was claimed under loaded
  readonly versionLoaded: boolean;
}

// True when the attempt is to be returned. The server with no live version may still be waiting for
// its first put, and a return then would throw away work that a later put can carry on.
export function shouldReturnLostVersion(input: LostVersionInput): boolean {
  return input.liveLoaded && !input.versionLoaded;
}
