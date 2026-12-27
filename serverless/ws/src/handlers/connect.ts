import type { APIGatewayProxyWebsocketEventV2 } from "aws-lambda";
import { verifyWebSocketIdentity } from "../components/auth";
import { assertSessionAllowed } from "../components/session";
import { findUserByAuthSubject } from "../components/user-repository";
import { deleteConnection, saveConnection } from "../components/ws-repository";

const ONE_DAY_SECONDS = 24 * 60 * 60;

export async function connectHandler(event: APIGatewayProxyWebsocketEventV2) {
  try {
    const identity = await verifyWebSocketIdentity(event);
    const connectionId = event.requestContext.connectionId;

    if (!connectionId) {
      return {
        statusCode: 400,
        body: "Missing connection id"
      };
    }

    const user = await findUserByAuthSubject(identity.subject);
    assertSessionAllowed(user, identity.authTime);

    const now = new Date();
    const ttl = Math.floor(now.getTime() / 1000) + ONE_DAY_SECONDS;

    await saveConnection({
      connectionId,
      userId: user.userId,
      username: identity.username,
      connectedAt: now.toISOString(),
      ttl
    });

    // Checked again now that the connection is listed: a revocation made in between would
    // have looked for connections to close before this one was there.
    try {
      assertSessionAllowed(await findUserByAuthSubject(identity.subject), identity.authTime);
    } catch (error) {
      await deleteConnection(connectionId);
      throw error;
    }

    return {
      statusCode: 200,
      body: "connected"
    };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return {
      statusCode: 401,
      body: message
    };
  }
}
