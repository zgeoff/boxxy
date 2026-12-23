// Answers a token mint that GitHub accepted with the failure given. A mint that GitHub refuses, such
// as one with a bad JWT, keeps its own answer, and so does every other request.
export function makeStubMintFailure(
  status: number,
  message: string,
): (request: Request, answer: () => Promise<Response>) => Promise<Response> {
  return async (request, answer) => {
    const response = await answer();

    const isMint = request.method === 'POST' && request.url.endsWith('/access_tokens');

    return isMint && response.ok ? Response.json({ message }, { status }) : response;
  };
}
