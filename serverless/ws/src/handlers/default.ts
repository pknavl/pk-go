/** Answers the app's keep-alive, which keeps API Gateway from closing an idle connection. */
export async function defaultHandler() {
  return {
    statusCode: 200,
    body: JSON.stringify({ type: "pong" })
  };
}
