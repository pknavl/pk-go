import type { APIGatewayProxyEventV2 } from "aws-lambda";
import { appRepository } from "../features/data/repository";
import { createNotificationService } from "../features/notifications/service";
import { createProposalService } from "../features/proposals/service";
import { createPublicSiteService } from "../features/public/service";
import { AppError, badRequest } from "../shared/app-error";
import { created, errorResponse, ok, parseJsonBody } from "../shared/http";

const publicSiteService = createPublicSiteService(appRepository);

const proposalService = createProposalService(
  appRepository,
  createNotificationService(appRepository)
);

/** Comfortably above the longest the form's fields add up to. */
const MAX_BODY_LENGTH = 40_000;

async function submitProposal(event: APIGatewayProxyEventV2) {
  const raw = event.isBase64Encoded
    ? Buffer.from(event.body ?? "", "base64").toString("utf8")
    : event.body;
  if (raw && raw.length > MAX_BODY_LENGTH) {
    throw badRequest("VALIDATION_FAILED", "The proposal is too long");
  }

  let body: unknown;
  try {
    body = parseJsonBody(raw);
  } catch {
    throw badRequest("VALIDATION_FAILED", "The request body must be JSON");
  }

  await proposalService.submit(body, {
    ip: event.requestContext.http.sourceIp,
    requestId: event.requestContext.requestId
  });
  // The same answer for everyone, so that it says nothing about who is already on record.
  return created({ ok: true });
}

const cacheHeaders = {
  "cache-control": "public, max-age=300"
};

export async function publicHandler(event: APIGatewayProxyEventV2) {
  try {
    const method = event.requestContext.http.method;
    const segments = event.rawPath.split("/").filter(Boolean);

    if (method === "POST" && segments.join("/") === "public/proposals") {
      return await submitProposal(event);
    }

    if (method === "GET" && segments.join("/") === "public/proposals") {
      const response = ok({ ok: true, open: await proposalService.isOpen() });
      return { ...response, headers: { ...response.headers, "cache-control": "no-store" } };
    }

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
    if (error instanceof AppError) {
      return errorResponse(error);
    }

    // Anyone can call these, so what went wrong inside is only logged.
    console.error("Public request failed", error);
    return errorResponse(
      new AppError({
        statusCode: 500,
        code: "INTERNAL_ERROR",
        message: "Something went wrong. Please try again."
      })
    );
  }
}
