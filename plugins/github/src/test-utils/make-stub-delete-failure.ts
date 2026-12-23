// Answers each branch delete with the failure given and never passes it on, so the branch stays.
// Every other request keeps its own answer.
export function makeStubDeleteFailure(
  status: number,
  message: string,
): (request: Request, answer: () => Promise<Response>) => Promise<Response> {
  return (request, answer) => {
    const isDelete = request.method === 'DELETE' && request.url.includes('/git/refs/heads/');

    return isDelete ? Promise.resolve(Response.json({ message }, { status })) : answer();
  };
}
