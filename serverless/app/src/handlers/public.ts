import type { APIGatewayProxyEventV2 } from "aws-lambda";
import { appRepository } from "../features/data/repository";
import { createPublicSiteService } from "../features/public/service";
import { errorResponse, ok } from "../shared/http";

const publicSiteService = createPublicSiteService(appRepository);

const cacheHeaders = {
  "cache-control": "public, max-age=300"
};

export async function publicHandler(event: APIGatewayProxyEventV2) {
  try {
    const method = event.requestContext.http.method;
    const segments = event.rawPath.split("/").filter(Boolean);

    if (method !== "GET") {
      return errorResponse({
        statusCode: 405,
        code: "METHOD_NOT_ALLOWED",
        message: "Public endpoints are read-only"
      });
    }

    if (segments.length === 2 && segments[0] === "public" && segments[1] === "site") {
      const site = await publicSiteService.getSite();
      const response = ok({ ok: true, ...site });
      return { ...response, headers: { ...response.headers, ...cacheHeaders } };
    }

    if (segments.length === 3 && segments[0] === "public" && segments[1] === "events") {
      const detail = await publicSiteService.getEventBySlug(decodeURIComponent(segments[2]!));
      if (!detail) {
        return errorResponse({
          statusCode: 404,
          code: "NOT_FOUND",
          message: "Event not found or not published"
        });
      }
      const response = ok({ ok: true, event: detail });
      return { ...response, headers: { ...response.headers, ...cacheHeaders } };
    }

    if (segments.length === 3 && segments[0] === "public" && segments[1] === "headshots") {
      const image = await publicSiteService.getHeadshot(decodeURIComponent(segments[2]!));
      if (!image) {
        return errorResponse({ statusCode: 404, code: "NOT_FOUND", message: "No headshot" });
      }
      return {
        statusCode: 200,
        headers: {
          "content-type": image.contentType,
          "x-content-type-options": "nosniff",
          ...cacheHeaders
        },
        body: image.data.toString("base64"),
        isBase64Encoded: true
      };
    }

    return errorResponse({
      statusCode: 404,
      code: "NOT_FOUND",
      message: `No route for ${method} ${event.rawPath}`
    });
  } catch (error) {
    return errorResponse(error);
  }
}
