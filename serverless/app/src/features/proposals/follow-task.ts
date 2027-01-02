import { makeId } from "../../shared/ids";
import { nowIso } from "../../shared/time";
import { hasOrgRole } from "../auth/access";
import type { AppRepository } from "../data/repository";
import { actionTypeOf } from "../domain/task-actions";
import type { AppRequestContext, Proposal, TaskRecord } from "../domain/types";

/** Records an organizer as handling a proposal, if nobody is yet. */
export async function takeOnIfNobodyHas(
  repository: AppRepository,
  context: AppRequestContext,
  task: TaskRecord
): Promise<TaskRecord> {
  if (task.assigneeIds.length > 0 || !hasOrgRole(context, ["organizer", "admin"])) {
    return task;
  }

  const updated = { ...task, assigneeIds: [context.actor.userId], updatedAt: nowIso() };
  await repository.saveTask(updated);
  await repository.saveAudit({
    auditId: makeId("audit"),
    actorUserId: context.actor.userId,
    entityType: "Task",
    entityId: task.taskId,
    action: "claim",
    before: task,
    after: updated,
    timestamp: nowIso(),
    requestContext: { requestId: context.requestId, source: "app" }
  });
  return updated;
}

/**
 * Carries a review task that someone completed or reopened by hand to its proposal. The other
 * direction is `syncActionTasks`, which saves tasks itself, so neither sets off the other.
 * Only New and In conversation are moved: later statuses are decisions, and a dismissed task
 * says nothing about the proposal.
 */
export async function followReviewTask(
  repository: AppRepository,
  context: AppRequestContext,
  before: TaskRecord,
  after: TaskRecord
): Promise<TaskRecord> {
  if (actionTypeOf(after) !== "review_proposal") {
    return after;
  }

  let move: [Proposal["status"], Proposal["status"]];
  if (after.status === "completed" && before.status !== "completed") {
    move = ["new", "in_conversation"];
  } else if (before.status === "completed" && !["completed", "dismissed"].includes(after.status)) {
    move = ["in_conversation", "new"];
  } else {
    return after;
  }

  const [from, to] = move;
  const proposal = await repository.findProposal(after.generatorId?.split(":")[1] ?? "");
  if (proposal?.status !== from) {
    return after;
  }

  await repository.saveProposal({ ...proposal, status: to, updatedAt: nowIso() });
  await repository.saveAudit({
    auditId: makeId("audit"),
    actorUserId: context.actor.userId,
    entityType: "Proposal",
    entityId: proposal.proposalId,
    action: "update",
    before: { status: from },
    after: { status: to },
    timestamp: nowIso(),
    requestContext: { requestId: context.requestId, source: "app" }
  });
  return to === "in_conversation" ? takeOnIfNobodyHas(repository, context, after) : after;
}
