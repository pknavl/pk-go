import { badRequest, notFound } from "../../shared/app-error";
import { makeId } from "../../shared/ids";
import { nowIso } from "../../shared/time";
import {
  assertEnumValue,
  optionalArrayOfStrings,
  optionalBoolean,
  optionalRecord,
  optionalString,
  requireString
} from "../../shared/validation";
import { organizerIds, requireOrganizer } from "../auth/access";
import type { AppRepository } from "../data/repository";
import {
  assertDueAfterFiring,
  audienceKinds,
  parseDue,
  parseWhen,
  type TaskTrigger,
  type TriggerAudience
} from "../domain/task-triggers";
import type { AppRequestContext } from "../domain/types";
import type { TaskTriggerStore } from "./store";

type Repository = AppRepository & TaskTriggerStore;

/** Newly named people must be active organizers. One who has since left can stay until removed. */
async function parseAudience(
  repository: Repository,
  value: unknown,
  current?: TriggerAudience
): Promise<TriggerAudience> {
  const record = optionalRecord(value, "audience") ?? {};
  const kind = assertEnumValue(record.kind, "audience.kind", audienceKinds);
  if (kind !== "assigned") {
    return { kind };
  }

  const assigneeIds = [
    ...new Set(optionalArrayOfStrings(record.assigneeIds, "audience.assigneeIds") ?? [])
  ];
  if (assigneeIds.length === 0) {
    throw badRequest("VALIDATION_FAILED", "Choose who the task is assigned to");
  }

  const kept = current?.kind === "assigned" ? current.assigneeIds : [];
  const organizers = organizerIds(await repository.listAllGrants());
  for (const userId of assigneeIds.filter((id) => !kept.includes(id))) {
    if (!organizers.has(userId) || (await repository.findUserById(userId))?.status !== "active") {
      throw badRequest("VALIDATION_FAILED", "Only an active organizer can be assigned");
    }
  }

  return { kind, assigneeIds };
}

export function createTaskTriggerService(repository: Repository) {
  function audit(
    context: AppRequestContext,
    triggerId: string,
    action: string,
    before: TaskTrigger | undefined,
    after: TaskTrigger | undefined
  ) {
    return repository.saveAudit({
      auditId: makeId("audit"),
      actorUserId: context.actor.userId,
      entityType: "TaskTrigger",
      entityId: triggerId,
      action,
      before,
      after,
      timestamp: nowIso(),
      requestContext: { requestId: context.requestId, ip: context.sourceIp, source: "app" }
    });
  }

  async function requireTrigger(triggerId: string) {
    const trigger = await repository.findTaskTrigger(triggerId);
    if (!trigger) {
      throw notFound("TASK_TRIGGER_NOT_FOUND", "That triggered task was not found");
    }

    return trigger;
  }

  return {
    async list(context: AppRequestContext) {
      requireOrganizer(context);
      return { ok: true as const, triggers: await repository.listTaskTriggers() };
    },

    async create(context: AppRequestContext, body: unknown) {
      requireOrganizer(context);
      const payload = optionalRecord(body, "body") ?? {};
      const when = parseWhen(payload.when);
      const due = parseDue(payload.due);
      assertDueAfterFiring(when, due);
      const now = nowIso();
      const trigger: TaskTrigger = {
        triggerId: makeId("trigger"),
        title: requireString(payload.title, "title"),
        description: optionalString(payload.description, "description"),
        when,
        due,
        audience: await parseAudience(repository, payload.audience),
        enabled: true,
        activeSince: now,
        createdAt: now,
        createdBy: context.actor.userId,
        updatedAt: now
      };

      await repository.saveTaskTrigger(trigger);
      await audit(context, trigger.triggerId, "create", undefined, trigger);
      return { ok: true as const, trigger };
    },

    /** Changes what it does from now on. Tasks already made are left alone. */
    async patch(context: AppRequestContext, triggerId: string, body: unknown) {
      requireOrganizer(context);
      const current = await requireTrigger(triggerId);
      const payload = optionalRecord(body, "body") ?? {};
      const when = payload.when === undefined ? current.when : parseWhen(payload.when);
      // Null removes the due date.
      const due = payload.due === undefined ? current.due : parseDue(payload.due);
      assertDueAfterFiring(when, due);
      const enabled = optionalBoolean(payload.enabled, "enabled") ?? current.enabled;
      const retimed =
        when.type !== current.when.type ||
        when.offset?.amount !== current.when.offset?.amount ||
        when.offset?.unit !== current.when.offset?.unit;
      const now = nowIso();
      const updated: TaskTrigger = {
        ...current,
        title: optionalString(payload.title, "title") ?? current.title,
        description:
          payload.description === undefined
            ? current.description
            : optionalString(payload.description, "description"),
        when,
        due,
        audience:
          payload.audience === undefined
            ? current.audience
            : await parseAudience(repository, payload.audience, current.audience),
        enabled,
        activeSince: retimed || (enabled && !current.enabled) ? now : current.activeSince,
        updatedAt: now
      };

      await repository.saveTaskTrigger(updated);
      const action = enabled === current.enabled ? "update" : enabled ? "resume" : "pause";
      await audit(context, triggerId, action, current, updated);
      return { ok: true as const, trigger: updated };
    },

    async remove(context: AppRequestContext, triggerId: string) {
      requireOrganizer(context);
      const current = await requireTrigger(triggerId);
      await repository.deleteTaskTrigger(triggerId);
      await audit(context, triggerId, "delete", current, undefined);
      return { ok: true as const };
    }
  };
}
