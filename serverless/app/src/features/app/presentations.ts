import type { AppRepository } from "../data/repository";
import type {
  AppRequestContext,
  Presentation,
  PresentationMaterial,
  PresenterOnEvent
} from "../domain/types";
import { badRequest, forbidden, notFound } from "../../shared/app-error";
import { makeId } from "../../shared/ids";
import { nowIso } from "../../shared/time";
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
  const { template } = await loadPresentation(repository, eventId, presentationId);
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
    if (mine?.template && !theirs.template) {
      await repository.savePresentation({ ...theirs, template: mine.template });
    }
  }

  return to;
}
