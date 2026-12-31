import type { AppRepository } from "../data/repository";
import { syncActionTasks } from "./task-actions";
import { taskActions } from "../domain/task-actions";
import { youtubeVideoId } from "../domain/youtube";
import { computeReminderSchedule, computeTaskExpiry } from "../domain/task-templates";
import type {
  AppRequestContext,
  Presentation,
  PresentationMaterial,
  PresenterOnEvent
} from "../domain/types";
import { badRequest, forbidden, notFound } from "../../shared/app-error";
import { makeId } from "../../shared/ids";
import { addDays, nowIso } from "../../shared/time";
import { optionalString, requireString } from "../../shared/validation";

/*
 * A presentation is one talk, given by one presenter or several. Each presenter on an event
 * points at one; what is shared between them hangs off it, and the rest stays their own.
 */

/** A presenter who has not been grouped with anyone has a presentation to themselves. */
export function presentationIdFor(presenter: PresenterOnEvent): string {
  return presenter.presentationId ?? `presentation_${presenter.userId}`;
}

const isLinked = (presenter: PresenterOnEvent) =>
  presenter.pipelineStatus !== "declined" && presenter.pipelineStatus !== "withdrew";

export async function presentersOf(
  repository: AppRepository,
  eventId: string,
  presentationId: string
): Promise<PresenterOnEvent[]> {
  return (await repository.listPresentersForEvent(eventId)).filter(
    (presenter) => isLinked(presenter) && presentationIdFor(presenter) === presentationId
  );
}

export async function loadPresentation(
  repository: AppRepository,
  eventId: string,
  presentationId: string
): Promise<Presentation> {
  const now = nowIso();
  return (
    (await repository.findPresentation(eventId, presentationId)) ?? {
      presentationId,
      eventId,
      createdAt: now,
      updatedAt: now
    }
  );
}

/** Organizers, and the confirmed presenters who give it. */
async function requireAccess(
  repository: AppRepository,
  context: AppRequestContext,
  organizer: boolean,
  eventId: string,
  presentationId: string
): Promise<PresenterOnEvent[]> {
  const presenters = await presentersOf(repository, eventId, presentationId);
  const gives = presenters.some(
    (p) => p.userId === context.actor.userId && p.pipelineStatus === "confirmed"
  );
  if (!organizer && !gives) {
    throw forbidden("GRANT_REQUIRED", "This presentation is not yours");
  }
  if (presenters.length === 0) {
    throw notFound("PRESENTATION_NOT_FOUND", "That presentation was not found");
  }

  return presenters;
}

export async function viewPresentation(input: {
  repository: AppRepository;
  context: AppRequestContext;
  organizer: boolean;
  eventId: string;
  presentationId: string;
  templateModifiedAt?: (itemId: string) => Promise<string | undefined>;
}) {
  const { repository, context, organizer, eventId, presentationId } = input;
  const presenters = await requireAccess(repository, context, organizer, eventId, presentationId);
  const { template, title, description, videoUrl } = await loadPresentation(
    repository,
    eventId,
    presentationId
  );
  const materials = await repository.listPresentationMaterials(eventId, presentationId);
  const names = new Map(
    (await repository.listUsers()).map((user) => [user.userId, user.displayName])
  );

  // Worth showing, but not worth failing the page over.
  const lastModifiedAt = template?.itemId
    ? await input.templateModifiedAt?.(template.itemId).catch(() => undefined)
    : undefined;

  return {
    presentationId,
    title,
    description,
    videoUrl,
    presenters: presenters.map((presenter) => ({
      userId: presenter.userId,
      name: presenter.programDisplayName ?? names.get(presenter.userId) ?? "Presenter"
    })),
    template: template
      ? { url: template.url, fileName: template.fileName, lastModifiedAt }
      : undefined,
    // Newest first. A file's address is only given out when it is asked for.
    materials: materials
      .sort((left, right) => right.addedAt.localeCompare(left.addedAt))
      .map(({ materialId, kind, name, value, addedBy, addedAt }) => ({
        materialId,
        kind,
        name,
        url: kind === "link" ? value : undefined,
        addedByName: names.get(addedBy) ?? "Someone",
        addedAt
      }))
  };
}

export async function addMaterial(input: {
  repository: AppRepository;
  context: AppRequestContext;
  organizer: boolean;
  eventId: string;
  presentationId: string;
  payload: Record<string, unknown>;
}): Promise<PresentationMaterial> {
  const { repository, context, organizer, eventId, presentationId, payload } = input;
  await requireAccess(repository, context, organizer, eventId, presentationId);

  const actor = context.actor.userId;
  const value = requireString(payload.value, "value").trim();
  const kind = payload.kind;
  if (kind === "file") {
    // Only something they uploaded here, or they could claim anyone's file and then read it.
    const own = `s3-private://private/presenter-assets/${eventId}/${actor}/presentation/`;
    if (!value.startsWith(own)) {
      throw badRequest("VALIDATION_FAILED", "That is not a file you uploaded for this event");
    }
  } else if (kind !== "link" || !/^https?:\/\/\S+$/i.test(value)) {
    throw badRequest("VALIDATION_FAILED", "Enter a link starting with https://");
  }

  const material: PresentationMaterial = {
    materialId: makeId("material"),
    eventId,
    presentationId,
    kind,
    name: optionalString(payload.name, "name")?.trim() || value,
    value,
    addedBy: actor,
    addedAt: nowIso()
  };
  await repository.savePresentationMaterial(material);
  return material;
}

export async function findFile(input: {
  repository: AppRepository;
  context: AppRequestContext;
  organizer: boolean;
  eventId: string;
  presentationId: string;
  materialId: string;
}): Promise<PresentationMaterial> {
  const { repository, context, organizer, eventId, presentationId, materialId } = input;
  await requireAccess(repository, context, organizer, eventId, presentationId);
  const material = (await repository.listPresentationMaterials(eventId, presentationId)).find(
    (entry) => entry.materialId === materialId && entry.kind === "file"
  );
  if (!material) {
    throw notFound("MATERIAL_NOT_FOUND", "That file was not found");
  }

  return material;
}

/**
 * Puts a presenter on someone else's presentation, or back on their own when `withUserId` is
 * blank. Returns the presentation they should now point at; the caller saves them.
 */
export async function regroupPresenter(input: {
  repository: AppRepository;
  eventDate: string;
  presenter: PresenterOnEvent;
  withUserId: string;
}): Promise<string | undefined> {
  const { repository, eventDate, presenter, withUserId } = input;
  const { eventId, userId } = presenter;
  const from = presentationIdFor(presenter);
  const shared = (await presentersOf(repository, eventId, from)).some((p) => p.userId !== userId);

  if (!withUserId) {
    // What was shared stays with the others, so they start afresh.
    return shared ? makeId("presentation") : presenter.presentationId;
  }

  const partner = await repository.findPresenterOnEvent(eventId, withUserId);
  if (withUserId === userId || !partner || !isLinked(partner)) {
    throw badRequest("VALIDATION_FAILED", "Choose another presenter at this event");
  }

  const to = presentationIdFor(partner);
  if (to === from) {
    return to;
  }
  if (!partner.presentationId) {
    await repository.savePresenterOnEvent({ ...partner, presentationId: to }, eventDate);
  }

  // Someone who was on their own brings their work with them.
  if (!shared) {
    for (const material of await repository.listPresentationMaterials(eventId, from)) {
      await repository.savePresentationMaterial({ ...material, presentationId: to });
      await repository.deletePresentationMaterial(material);
    }
    const mine = await repository.findPresentation(eventId, from);
    const theirs = await loadPresentation(repository, eventId, to);
    if (mine) {
      // What the others already have wins.
      await repository.savePresentation({
        ...theirs,
        template: theirs.template ?? mine.template,
        title: theirs.title ?? mine.title,
        description: theirs.description ?? mine.description,
        videoUrl: theirs.videoUrl ?? mine.videoUrl
      });
    }
  }

  return to;
}

/** YouTube's own limits, since that is where these end up. */
const MAX_TITLE = 100;
const MAX_DESCRIPTION = 5000;

/** The title and description the video of the talk is published under. */
export async function saveVideoDetails(input: {
  repository: AppRepository;
  context: AppRequestContext;
  organizer: boolean;
  eventId: string;
  presentationId: string;
  payload: Record<string, unknown>;
}): Promise<Presentation> {
  const { repository, context, organizer, eventId, presentationId, payload } = input;
  const presenters = await requireAccess(repository, context, organizer, eventId, presentationId);
  const title = requireString(payload.title, "title").trim();
  const description = requireString(payload.description, "description").trim();
  if (title.length > MAX_TITLE || description.length > MAX_DESCRIPTION) {
    throw badRequest(
      "VALIDATION_FAILED",
      `Keep the title to ${MAX_TITLE} characters and the description to ${MAX_DESCRIPTION}`
    );
  }

  const presentation = {
    ...(await loadPresentation(repository, eventId, presentationId)),
    title,
    description,
    updatedAt: nowIso()
  };
  await repository.savePresentation(presentation);
  // One answer serves everyone who gave the talk.
  await syncActionTasks({
    repository,
    actorUserId: context.actor.userId,
    eventId,
    type: "submit_video_details",
    matches: (task) => presenters.some((p) => p.userId === task.subjectUserId),
    facts: { presentation }
  });
  return presentation;
}

/** Organizers say where the video ended up; a blank address takes it away. */
export async function saveVideoLink(input: {
  repository: AppRepository;
  context: AppRequestContext;
  organizer: boolean;
  eventId: string;
  presentationId: string;
  payload: Record<string, unknown>;
}): Promise<Presentation> {
  const { repository, context, organizer, eventId, presentationId, payload } = input;
  if (!organizer) {
    throw forbidden("GRANT_REQUIRED", "Only organizers may set the video link");
  }
  await requireAccess(repository, context, organizer, eventId, presentationId);

  const videoUrl = optionalString(payload.videoUrl, "videoUrl")?.trim() || undefined;
  if (videoUrl && !youtubeVideoId(videoUrl)) {
    throw badRequest("VALIDATION_FAILED", "Enter the address of a YouTube video");
  }

  const presentation = {
    ...(await loadPresentation(repository, eventId, presentationId)),
    videoUrl,
    updatedAt: nowIso()
  };
  await repository.savePresentation(presentation);
  return presentation;
}

export const videoDetailsTemplateId = "presenter-video-details";

/** How long after a night its presenters are still asked, so that old events stay quiet. */
const ASK_FOR_DAYS = 30;

/** Run on a schedule: once a night is over, asks its presenters to name and describe their talk. */
export async function requestVideoDetails(
  repository: AppRepository,
  now = nowIso()
): Promise<void> {
  const earliest = addDays(now, -ASK_FOR_DAYS);

  for (const event of await repository.listEvents()) {
    const over = computeTaskExpiry(event);
    if (event.status === "cancelled" || event.archivedAt || over > now || over < earliest) {
      continue;
    }

    const tasks = await repository.listTasksForEvent(event.eventId);
    for (const presenter of await repository.listPresentersForEvent(event.eventId)) {
      const { userId } = presenter;
      // Asked once: a finished or dismissed task counts.
      if (
        presenter.pipelineStatus !== "confirmed" ||
        tasks.some(
          (task) => task.templateId === videoDetailsTemplateId && task.subjectUserId === userId
        )
      ) {
        continue;
      }

      const presentation = await repository.findPresentation(
        event.eventId,
        presentationIdFor(presenter)
      );
      const user = await repository.findUserById(userId);
      if (
        user?.status !== "active" ||
        taskActions.submit_video_details.isComplete({ presentation })
      ) {
        continue;
      }

      const dueDate = addDays(now, 14);
      await repository.saveTask({
        // Predictable, so that simultaneous runs cannot create two.
        taskId: `task_video_${event.eventId}_${userId}`,
        eventId: event.eventId,
        title: "Add your talk's title and description",
        description: "Thanks for presenting! These go with the video of your talk on YouTube.",
        templateId: videoDetailsTemplateId,
        actionType: "submit_video_details",
        generatorId: `generator:${videoDetailsTemplateId}`,
        assigneeIds: [userId],
        eligibleRoles: ["presenter"],
        assignmentMode: "assigned",
        reminderPolicy: "default",
        status: "open",
        subjectUserId: userId,
        visibility: "subject_and_organizers",
        dueDate,
        ...computeReminderSchedule(dueDate, now),
        createdAt: now,
        createdBy: "system",
        updatedAt: now
      });
    }
  }
}
