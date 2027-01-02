import type { APIGatewayProxyEventV2, APIGatewayProxyStructuredResultV2 } from "aws-lambda";
import { RECENT_WRITES_HEADER, trackingWrites } from "../features/data/recent-writes";
import { resolveRequestContext } from "../features/auth/context";
import { createIdentityService } from "../features/auth/identity";
import { createAppService } from "../features/app/service";
import { createRedirectPublisher } from "../features/redirects/publisher";
import { appRepository } from "../features/data/repository";
import { createMailchimpService } from "../features/integrations/mailchimp-service";
import { createOneDriveService } from "../features/integrations/onedrive-service";
import { createProposalService } from "../features/proposals/service";
import { createTaskTriggerService } from "../features/task-triggers/service";
import { createSlackService } from "../features/integrations/slack-service";
import { createSesEmailSender } from "../features/notifications/senders";
import { createConnectionCloser } from "../features/realtime/connections";
import { createNotificationService } from "../features/notifications/service";
import { assertPrivateAssetAccess } from "../features/uploads/access";
import { createProfilePhotoStore } from "../features/uploads/profile-photos";
import {
  createUploadService,
  isPrivateAssetValue,
  MAX_ORIGINAL_PHOTO_BYTES,
  MAX_PROFILE_PHOTO_BYTES,
  organizerOnlyAssetKinds,
  parsePrivateAssetKey,
  privateAssetKeyFromValue,
  type PresenterUploadAssetKind
} from "../features/uploads/service";
import { buildExpensesCsv, buildExpensesPdf, filterExpenses } from "../features/expenses/export";
import { created, errorResponse, ok, parseJsonBody } from "../shared/http";
import { requireEventAccess, requireOrganizer } from "../features/auth/access";
import { badRequest } from "../shared/app-error";

const notificationService = createNotificationService(appRepository);
const identityService = createIdentityService();
const mailchimpService = createMailchimpService();
const onedriveService = createOneDriveService();
const service = createAppService(
  appRepository,
  notificationService,
  identityService,
  mailchimpService,
  onedriveService,
  createSesEmailSender(),
  createConnectionCloser(),
  createProfilePhotoStore(),
  createRedirectPublisher()
);
const proposalService = createProposalService(appRepository, notificationService);
const slackService = createSlackService(appRepository);
const triggerService = createTaskTriggerService(appRepository);
const uploadService = createUploadService();

function segmentsFor(event: APIGatewayProxyEventV2): string[] {
  return event.rawPath.split("/").filter(Boolean);
}

function queryFor(event: APIGatewayProxyEventV2): Record<string, string | undefined> {
  return event.queryStringParameters ?? {};
}

function photoUpload(userId: string, body: unknown) {
  const upload = body as { contentLength?: unknown; original?: unknown } | undefined;
  const size = upload?.contentLength;
  const original = upload?.original === true;
  const limit = original ? MAX_ORIGINAL_PHOTO_BYTES : MAX_PROFILE_PHOTO_BYTES;
  if (!Number.isInteger(size) || Number(size) < 1 || Number(size) > limit) {
    throw badRequest(
      "VALIDATION_FAILED",
      `Profile photos must be ${limit / 1024 / 1024} MB or smaller`
    );
  }

  return uploadService.createProfilePhotoUpload({
    userId,
    contentLength: Number(size),
    original
  });
}

export async function v1Handler(event: APIGatewayProxyEventV2) {
  const { result, written } = await trackingWrites(event.headers?.[RECENT_WRITES_HEADER], () =>
    route(event)
  );
  return written
    ? { ...result, headers: { ...result.headers, [RECENT_WRITES_HEADER]: written } }
    : result;
}

async function route(event: APIGatewayProxyEventV2): Promise<APIGatewayProxyStructuredResultV2> {
  try {
    const context = await resolveRequestContext(event, appRepository);
    const method = event.requestContext.http.method;
    const segments = segmentsFor(event);
    const body = parseJsonBody<unknown>(event.body);

    if (segments.length === 2 && segments[0] === "v1" && segments[1] === "me") {
      if (method === "GET") {
        return ok(await service.getMe(context));
      }
      if (method === "PATCH") {
        return ok(await service.patchMe(context, body));
      }
    }

    if (segments.join("/") === "v1/proposal-intake") {
      if (method === "GET") {
        return ok(await proposalService.getIntake(context));
      }
      if (method === "PUT") {
        return ok(await proposalService.setIntake(context, body));
      }
    }

    if (segments[0] === "v1" && segments[1] === "proposals") {
      if (segments.length === 2 && method === "GET") {
        return ok(await proposalService.list(context, queryFor(event)));
      }
      if (segments.length === 3 && method === "GET") {
        return ok(await proposalService.get(context, segments[2]!));
      }
      if (segments.length === 3 && method === "PATCH") {
        return ok(await proposalService.patch(context, segments[2]!, body));
      }
    }

    if (segments.join("/") === "v1/me/task-count" && method === "GET") {
      return ok(await service.countMyOpenTasks(context));
    }

    if (segments[0] === "v1" && segments[1] === "me" && method === "POST") {
      const action = segments.slice(2).join("/");

      if (action === "email/check") {
        return ok(await service.checkMyEmail(context, body));
      }

      if (action === "email") {
        return ok(await service.syncMyEmail(context));
      }

      if (action === "photo-upload") {
        return ok(await photoUpload(context.actor.userId, body));
      }
    }

    if (segments.length === 2 && segments[0] === "v1" && segments[1] === "users") {
      if (method === "GET") {
        return ok(await service.listUsers(context, queryFor(event)));
      }
      if (method === "POST") {
        return created(await service.createUser(context, body));
      }
    }

    if (segments.length === 3 && segments[0] === "v1" && segments[1] === "users") {
      const userId = segments[2]!;
      if (method === "GET") {
        return ok(await service.getUser(context, userId));
      }
      if (method === "DELETE") {
        return ok(await service.deleteUser(context, segments[2]!));
      }
      if (method === "PATCH") {
        return ok(await service.patchUser(context, userId, body));
      }
    }

    if (
      method === "POST" &&
      segments.length === 4 &&
      segments[0] === "v1" &&
      segments[1] === "users" &&
      segments[3] === "photo-upload"
    ) {
      const userId = segments[2]!;
      await service.requirePhotoEditor(context, userId);
      return ok(await photoUpload(userId, body));
    }

    if (
      segments.length === 4 &&
      segments[0] === "v1" &&
      segments[1] === "users" &&
      segments[3] === "grants"
    ) {
      const userId = segments[2]!;
      if (method === "POST") {
        return created(await service.issueGrant(context, userId, body));
      }
    }

    if (
      segments.length === 5 &&
      segments[0] === "v1" &&
      segments[1] === "users" &&
      segments[3] === "grants"
    ) {
      const userId = segments[2]!;
      const grantId = decodeURIComponent(segments[4]!);
      if (method === "DELETE") {
        return ok(await service.revokeGrant(context, userId, grantId));
      }
    }

    if (
      segments.length === 4 &&
      segments[0] === "v1" &&
      segments[1] === "users" &&
      segments[3] === "deactivate"
    ) {
      if (method === "POST") {
        return ok(await service.deactivateUser(context, segments[2]!, body));
      }
    }

    if (
      segments.length === 4 &&
      segments[0] === "v1" &&
      segments[1] === "users" &&
      segments[3] === "handover"
    ) {
      if (method === "GET") {
        return ok(await service.getUserHandover(context, segments[2]!));
      }
    }

    if (
      segments.length === 4 &&
      segments[0] === "v1" &&
      segments[1] === "users" &&
      segments[3] === "invite"
    ) {
      if (method === "POST") {
        return ok(await service.inviteUser(context, segments[2]!));
      }
    }

    if (
      segments.length === 4 &&
      segments[0] === "v1" &&
      segments[1] === "users" &&
      segments[3] === "account"
    ) {
      if (method === "GET") {
        return ok(await service.getUserAccount(context, segments[2]!));
      }
    }

    if (
      segments.length === 5 &&
      segments[0] === "v1" &&
      segments[1] === "users" &&
      segments[3] === "password" &&
      segments[4] === "reset"
    ) {
      if (method === "POST") {
        return ok(await service.resetUserPassword(context, segments[2]!));
      }
    }

    if (
      segments.length === 4 &&
      segments[0] === "v1" &&
      segments[1] === "users" &&
      segments[3] === "reactivate"
    ) {
      if (method === "POST") {
        return ok(await service.reactivateUser(context, segments[2]!));
      }
    }

    if (
      segments.length === 4 &&
      segments[0] === "v1" &&
      segments[1] === "users" &&
      segments[3] === "unarchive"
    ) {
      if (method === "POST") {
        return ok(await service.unarchiveUser(context, segments[2]!));
      }
    }

    if (
      segments.length === 4 &&
      segments[0] === "v1" &&
      segments[1] === "users" &&
      segments[3] === "archive"
    ) {
      if (method === "POST") {
        return ok(await service.archiveUser(context, segments[2]!));
      }
    }

    if (
      segments.length === 4 &&
      segments[0] === "v1" &&
      segments[1] === "users" &&
      segments[3] === "comments"
    ) {
      const userId = segments[2]!;
      if (method === "GET") {
        return ok(await service.listUserComments(context, userId));
      }
      if (method === "POST") {
        return created(await service.addUserComment(context, userId, body));
      }
    }

    if (segments.length === 2 && segments[0] === "v1" && segments[1] === "venues") {
      if (method === "GET") {
        return ok(await service.listVenues(context));
      }
      if (method === "POST") {
        return created(await service.createVenue(context, body));
      }
    }

    if (segments.length === 3 && segments[0] === "v1" && segments[1] === "venues") {
      if (method === "PATCH") {
        return ok(await service.patchVenue(context, segments[2]!, body));
      }
      if (method === "DELETE") {
        return ok(await service.deleteVenue(context, segments[2]!));
      }
    }

    if (segments.length === 2 && segments[0] === "v1" && segments[1] === "contacts") {
      if (method === "GET") {
        return ok(await service.listContacts(context));
      }
    }

    if (segments.length === 2 && segments[0] === "v1" && segments[1] === "events") {
      if (method === "GET") {
        return ok(await service.listEvents(context, queryFor(event)));
      }
      if (method === "POST") {
        return created(await service.createEvent(context, body));
      }
    }

    if (segments.length === 2 && segments[0] === "v1" && segments[1] === "expenses") {
      if (method === "GET") {
        return ok(await service.listExpenses(context));
      }
      if (method === "POST") {
        return created(await service.createExpense(context, body));
      }
    }

    if (
      segments.length === 3 &&
      segments[0] === "v1" &&
      segments[1] === "expenses" &&
      segments[2] === "export"
    ) {
      if (method === "GET") {
        requireOrganizer(context);
        const query = queryFor(event);
        const format = (query.format ?? "csv").toLowerCase();
        const filters = { eventId: query.eventId, status: query.status };
        const { expenses } = await service.listExpenses(context);
        const filtered = filterExpenses(expenses, filters);
        const users = await appRepository.listUsers();
        const displayNames = Object.fromEntries(
          users.map((user) => [user.userId, user.displayName])
        );
        const stamp = new Date().toISOString().slice(0, 10);

        if (format === "csv") {
          return {
            statusCode: 200,
            headers: {
              "content-type": "text/csv; charset=utf-8",
              "content-disposition": `attachment; filename="expenses-${stamp}.csv"`
            },
            body: buildExpensesCsv(filtered, displayNames)
          };
        }

        if (format === "pdf") {
          const pdfBytes = await buildExpensesPdf(filtered, {
            title: filters.eventId ? `Expense Report - ${filters.eventId}` : "Expense Report",
            displayNames
          });
          return {
            statusCode: 200,
            headers: {
              "content-type": "application/pdf",
              "content-disposition": `attachment; filename="expenses-${stamp}.pdf"`
            },
            body: Buffer.from(pdfBytes).toString("base64"),
            isBase64Encoded: true
          };
        }

        throw badRequest("VALIDATION_FAILED", "Query 'format' must be 'csv' or 'pdf'");
      }
    }

    if (segments.length === 3 && segments[0] === "v1" && segments[1] === "expenses") {
      if (method === "PATCH") {
        return ok(await service.patchExpense(context, segments[2]!, body));
      }
    }

    if (segments.length === 3 && segments[0] === "v1" && segments[1] === "events") {
      const eventId = segments[2]!;
      if (method === "GET") {
        return ok(await service.getEvent(context, eventId));
      }
      if (method === "PATCH") {
        return ok(await service.patchEvent(context, eventId, body));
      }
      if (method === "DELETE") {
        return ok(await service.archiveEvent(context, eventId));
      }
    }

    if (
      segments.length === 4 &&
      segments[0] === "v1" &&
      segments[1] === "events" &&
      segments[3] === "cancel"
    ) {
      if (method === "POST") {
        return ok(await service.cancelEvent(context, segments[2]!));
      }
    }

    if (
      segments.length === 4 &&
      segments[0] === "v1" &&
      segments[1] === "events" &&
      segments[3] === "sessions"
    ) {
      const eventId = segments[2]!;
      if (method === "GET") {
        return ok(await service.listSessions(context, eventId));
      }
      if (method === "POST") {
        return created(await service.createSession(context, eventId, body));
      }
    }

    if (
      segments.length === 5 &&
      segments[0] === "v1" &&
      segments[1] === "events" &&
      segments[3] === "sessions"
    ) {
      const eventId = segments[2]!;
      const sessionId = segments[4]!;
      if (method === "PATCH") {
        return ok(await service.patchSession(context, eventId, sessionId, body));
      }
      if (method === "DELETE") {
        return ok(await service.deleteSession(context, eventId, sessionId));
      }
    }

    if (
      segments.length === 4 &&
      segments[0] === "v1" &&
      segments[1] === "events" &&
      segments[3] === "presenters"
    ) {
      const eventId = segments[2]!;
      if (method === "GET") {
        return ok(await service.listPresenters(context, eventId));
      }
      if (method === "POST") {
        return created(await service.createPresenter(context, eventId, body));
      }
    }

    if (
      segments.length === 5 &&
      segments[0] === "v1" &&
      segments[1] === "events" &&
      segments[3] === "presenters" &&
      segments[4] === "reorder"
    ) {
      if (method === "POST") {
        return ok(await service.reorderPresenters(context, segments[2]!, body));
      }
    }

    if (
      segments.length === 5 &&
      segments[0] === "v1" &&
      segments[1] === "events" &&
      segments[3] === "presenters"
    ) {
      const eventId = segments[2]!;
      const userId = segments[4]!;
      if (method === "PATCH") {
        return ok(await service.patchPresenter(context, eventId, userId, body));
      }
      if (method === "DELETE") {
        return ok(await service.deletePresenter(context, eventId, userId));
      }
    }

    if (
      segments.length === 6 &&
      segments[0] === "v1" &&
      segments[1] === "events" &&
      segments[3] === "presenters" &&
      segments[5] === "invite"
    ) {
      if (method === "POST") {
        return ok(await service.invitePresenter(context, segments[2]!, segments[4]!));
      }
    }

    if (
      segments.length === 6 &&
      segments[0] === "v1" &&
      segments[1] === "events" &&
      segments[3] === "presenters" &&
      segments[5] === "onedrive-template"
    ) {
      if (method === "POST") {
        return ok(await service.provisionPresenterTemplate(context, segments[2]!, segments[4]!));
      }
    }

    if (
      segments.length === 4 &&
      segments[0] === "v1" &&
      segments[1] === "events" &&
      segments[3] === "tasks"
    ) {
      const eventId = segments[2]!;
      if (method === "GET") {
        return ok(await service.listTasks(context, eventId, queryFor(event)));
      }
      if (method === "POST") {
        return created(await service.createTask(context, eventId, body));
      }
    }

    if (
      segments.length === 4 &&
      segments[0] === "v1" &&
      segments[1] === "events" &&
      segments[3] === "dashboard"
    ) {
      if (method === "GET") {
        return ok(await service.getEventDashboard(context, segments[2]!));
      }
    }

    if (
      segments.length === 4 &&
      segments[0] === "v1" &&
      segments[1] === "events" &&
      segments[3] === "roster-matrix"
    ) {
      if (method === "GET") {
        return ok(await service.getRosterMatrix(context, segments[2]!));
      }
    }

    if (
      segments.length === 4 &&
      segments[0] === "v1" &&
      segments[1] === "events" &&
      segments[3] === "rehearsal-summaries"
    ) {
      const eventId = segments[2]!;
      if (method === "GET") {
        requireOrganizer(context);
        return ok({
          ok: true,
          summaries: await notificationService.previewRehearsalSummaries(eventId)
        });
      }
      if (method === "POST") {
        requireOrganizer(context);
        const payload = (body ?? {}) as { sessionIds?: string[] };
        const result = await notificationService.queueRehearsalSummaryNotifications(
          context,
          eventId,
          {
            sessionIds: Array.isArray(payload.sessionIds) ? payload.sessionIds : undefined,
            includeAllDates: true
          }
        );
        return ok({ ok: true, ...result });
      }
    }

    if (segments.length === 2 && segments[0] === "v1" && segments[1] === "tasks") {
      if (method === "GET") {
        return ok(await service.listWorkspace(context));
      }
    }

    if (segments.length === 3 && segments[0] === "v1" && segments[1] === "tasks") {
      const taskId = segments[2]!;
      if (method === "PATCH") {
        return ok(await service.patchTask(context, taskId, body));
      }
    }

    if (
      segments.length === 4 &&
      segments[0] === "v1" &&
      segments[1] === "tasks" &&
      segments[3] === "claim"
    ) {
      if (method === "POST") {
        return ok(await service.claimTask(context, segments[2]!));
      }
    }

    if (
      segments.length === 4 &&
      segments[0] === "v1" &&
      segments[1] === "tasks" &&
      segments[3] === "complete"
    ) {
      if (method === "POST") {
        return ok(await service.completeTask(context, segments[2]!, body));
      }
    }

    if (
      segments.length === 4 &&
      segments[0] === "v1" &&
      segments[1] === "tasks" &&
      segments[3] === "dismiss"
    ) {
      if (method === "POST") {
        return ok(await service.dismissTask(context, segments[2]!, body));
      }
    }

    if (segments[0] === "v1" && segments[1] === "task-triggers") {
      if (segments.length === 2 && method === "GET") {
        return ok(await triggerService.list(context));
      }
      if (segments.length === 2 && method === "POST") {
        return created(await triggerService.create(context, body));
      }
      if (segments.length === 3 && method === "PATCH") {
        return ok(await triggerService.patch(context, segments[2]!, body));
      }
      if (segments.length === 3 && method === "DELETE") {
        return ok(await triggerService.remove(context, segments[2]!));
      }
    }

    if (segments.length === 2 && segments[0] === "v1" && segments[1] === "audit") {
      if (method === "GET") {
        return ok(await service.listAudit(context, queryFor(event)));
      }
    }

    if (segments.length === 2 && segments[0] === "v1" && segments[1] === "redirects") {
      if (method === "GET") {
        return ok(await service.getRedirects(context));
      }
      if (method === "PUT") {
        return ok(await service.putRedirects(context, body));
      }
    }

    if (segments[0] === "v1" && segments[1] === "integrations" && segments[2] === "slack") {
      const action = segments.slice(3).join("/");
      if (method === "GET" && action === "status") {
        return ok(slackService.status());
      }
      if (method === "POST") {
        if (action === "link-by-email") {
          return ok(await slackService.linkCurrentUserByEmail(context));
        }
        if (action === "sign-in/start") {
          return ok(await slackService.startSignIn(context, body));
        }
        if (action === "sign-in/complete") {
          return ok(await slackService.completeSignIn(context, body));
        }
        if (action === "unlink") {
          return ok(await slackService.unlinkCurrentUser(context));
        }
      }
    }

    if (segments.length === 4 && segments[0] === "v1" && segments[1] === "users") {
      const userId = segments[2]!;
      if (segments[3] === "slack-access" && method === "PUT") {
        return ok(await slackService.setAccess(context, userId, body));
      }
      if (segments[3] === "slack") {
        if (method === "PUT") {
          return ok(await slackService.linkUser(context, userId, body));
        }
        if (method === "DELETE") {
          return ok(await slackService.unlinkUser(context, userId));
        }
      }
    }

    if (
      segments.length === 4 &&
      segments[0] === "v1" &&
      segments[1] === "presenter" &&
      segments[2] === "me" &&
      segments[3] === "events"
    ) {
      if (method === "GET") {
        return ok(await service.listPresenterMeEvents(context));
      }
    }

    if (
      segments.length === 4 &&
      segments[0] === "v1" &&
      segments[1] === "events" &&
      segments[3] === "rsvp"
    ) {
      if (method === "GET") {
        return ok(await service.getMyRsvp(context, segments[2]!));
      }
      if (method === "PUT") {
        return ok(await service.putMyRsvp(context, segments[2]!, body));
      }
    }

    if (
      segments.length === 5 &&
      segments[0] === "v1" &&
      segments[1] === "presenter" &&
      segments[2] === "me" &&
      segments[3] === "events"
    ) {
      if (method === "PATCH") {
        return ok(await service.patchPresenterMeEvent(context, segments[4]!, body));
      }
    }

    if (segments[0] === "v1" && segments[1] === "events" && segments[3] === "presentations") {
      const eventId = segments[2]!;
      const presentationId = segments[4]!;
      if (segments.length === 5 && method === "GET") {
        return ok(await service.getPresentation(context, eventId, presentationId));
      }
      if (segments.length === 5 && method === "PATCH") {
        return ok(await service.patchPresentation(context, eventId, presentationId, body));
      }
      if (segments.length === 6 && segments[5] === "materials" && method === "POST") {
        return created(
          await service.addPresentationMaterial(context, eventId, presentationId, body)
        );
      }
      if (segments.length === 7 && segments[5] === "materials" && method === "GET") {
        const file = await service.getPresentationFile(
          context,
          eventId,
          presentationId,
          segments[6]!
        );
        return ok({
          ok: true,
          url: await uploadService.createPrivateDownloadUrl(
            privateAssetKeyFromValue(file.value),
            file.name
          )
        });
      }
    }

    if (
      segments.length === 4 &&
      segments[0] === "v1" &&
      segments[1] === "events" &&
      segments[3] === "uploads"
    ) {
      if (method === "POST") {
        const payload = parseJsonBody<Record<string, unknown>>(event.body);
        const eventId = segments[2]!;

        const assetKind = payload.assetKind;
        const fileName = payload.fileName;
        const contentType = payload.contentType;

        const validKinds = ["headshot", "presentation", "receipt", "poster"] as const;

        if (
          !validKinds.includes(assetKind as (typeof validKinds)[number]) ||
          typeof fileName !== "string" ||
          typeof contentType !== "string"
        ) {
          throw badRequest(
            "VALIDATION_FAILED",
            "Upload requests require assetKind, fileName, and contentType"
          );
        }

        if (
          organizerOnlyAssetKinds.includes(assetKind as (typeof organizerOnlyAssetKinds)[number])
        ) {
          requireOrganizer(context);
        } else {
          requireEventAccess(context, eventId, ["presenter", "emcee", "volunteer"]);
        }

        // An organizer may upload a presenter's headshot, which is filed as theirs.
        const ownerId =
          assetKind === "headshot" && typeof payload.userId === "string" && payload.userId
            ? payload.userId
            : context.actor.userId;
        if (ownerId !== context.actor.userId) {
          requireOrganizer(context);
          // Refuses anyone who isn't on record, before the ID goes into a file's path.
          await service.requirePhotoUploadFor(context, ownerId);
        }

        return ok(
          await uploadService.createPresenterAssetUpload({
            eventId,
            userId: ownerId,
            assetKind: assetKind as PresenterUploadAssetKind,
            fileName,
            contentType
          })
        );
      }
    }

    if (
      segments.length === 3 &&
      segments[0] === "v1" &&
      segments[1] === "assets" &&
      segments[2] === "resolve"
    ) {
      if (method === "POST") {
        const payload = (body ?? {}) as { value?: unknown };
        const value = typeof payload.value === "string" ? payload.value : "";

        if (!isPrivateAssetValue(value)) {
          throw badRequest("VALIDATION_FAILED", "Field 'value' must be a private asset reference");
        }

        const parts = parsePrivateAssetKey(privateAssetKeyFromValue(value));
        if (!parts) {
          throw badRequest("VALIDATION_FAILED", "Unrecognized private asset reference");
        }

        assertPrivateAssetAccess(context, parts);

        return ok({
          ok: true,
          url: await uploadService.createPrivateDownloadUrl(parts.key),
          expiresInSeconds: 60 * 15
        });
      }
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
