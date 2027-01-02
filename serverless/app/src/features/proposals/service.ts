import { createHash } from "node:crypto";
import { AppError, badRequest, notFound } from "../../shared/app-error";
import { makeId } from "../../shared/ids";
import { nowIso } from "../../shared/time";
import { assertEnumValue, optionalBoolean, optionalRecord } from "../../shared/validation";
import { syncActionTasks } from "../app/task-actions";
import { requireOrganizer } from "../auth/access";
import type { AppRepository } from "../data/repository";
import { normalizePhone } from "../domain/contact";
import { parseProposalAnswers } from "../domain/proposal";
import {
  GENERAL_EVENT_ID,
  proposalStatuses,
  type AppRequestContext,
  type AuditEntry,
  type Proposal,
  type ProposalIntake,
  type TaskRecord,
  type User
} from "../domain/types";
import { availableDisplayName } from "../domain/user-names";
import type { NotificationService } from "../notifications/service";
import { takeOnIfNobodyHas } from "./follow-task";

const HOUR = 60 * 60;

/**
 * How many proposals are taken, so that a bot can't bury organizers in tasks. One address is
 * held to less than everyone together, so that it can't use up the whole allowance.
 */
export const submissionLimits = {
  perAddressPerHour: 3,
  perHour: 10,
  perDay: 30
};

export interface ProposalView extends Proposal {
  /** The person's record as it stands. Absent if it has since gone. */
  contact?: { userId: string; displayName: string; status: string; archivedAt?: string };
  /** Who is handling it: the assignees of its review task. */
  handledBy: { userId: string; displayName: string }[];
}

/** One change of status, or of who is handling it. */
export interface ProposalHistoryEntry {
  at: string;
  by: string;
  status?: Proposal["status"];
  assignees?: string[];
  /** The person who made the change took it on themselves. */
  tookItOn?: boolean;
}

function closedError() {
  return new AppError({
    statusCode: 503,
    code: "PROPOSALS_CLOSED",
    message: "We're not taking proposals through the website just now."
  });
}

const isOpen = (intake: ProposalIntake | undefined) => intake?.open !== false;

/**
 * Says which of the limits on everyone together has been passed, if one has. Passing the limit
 * on one address is only refused.
 */
async function claimAllowance(
  repository: AppRepository,
  ip: string | undefined,
  epoch: number
): Promise<"hourly_limit" | "daily_limit" | undefined> {
  const seconds = Math.floor(Date.now() / 1000);
  const hour = Math.floor(seconds / HOUR);
  const day = Math.floor(seconds / (24 * HOUR));
  // The address is hashed, and forgotten within a couple of hours.
  const address = createHash("sha256")
    .update(ip ?? "")
    .digest("hex")
    .slice(0, 32);
  const claim = (bucket: string, limit: number, keptFor: number) =>
    repository.claimSlot(bucket, limit, seconds + keptFor);

  const own = `proposal#address#${address}#${hour}`;
  if (!(await claim(own, submissionLimits.perAddressPerHour, 2 * HOUR))) {
    throw new AppError({
      statusCode: 429,
      code: "TOO_MANY_PROPOSALS",
      message: "You've sent several proposals. Please try again later."
    });
  }
  if (!(await claim(`proposal#hour#${hour}#${epoch}`, submissionLimits.perHour, 2 * HOUR))) {
    return "hourly_limit";
  }
  if (!(await claim(`proposal#day#${day}#${epoch}`, submissionLimits.perDay, 48 * HOUR))) {
    return "daily_limit";
  }
  return undefined;
}

const nameOf = (users: Map<string, User>, userId: string) =>
  users.get(userId)?.displayName ?? "Someone";

function view(
  proposal: Proposal,
  users: Map<string, User>,
  task: TaskRecord | undefined
): ProposalView {
  const user = users.get(proposal.userId);
  return {
    ...proposal,
    contact: user && {
      userId: user.userId,
      displayName: user.displayName,
      status: user.status,
      archivedAt: user.archivedAt
    },
    handledBy: (task?.assigneeIds ?? []).map((userId) => ({
      userId,
      displayName: nameOf(users, userId)
    }))
  };
}

const usersById = async (repository: AppRepository) =>
  new Map((await repository.listUsers()).map((user) => [user.userId, user]));

/** Read from the audit log, giving only who, when and what changed. */
async function historyOf(
  repository: AppRepository,
  proposal: Proposal,
  users: Map<string, User>
): Promise<ProposalHistoryEntry[]> {
  const [own, task] = await Promise.all([
    repository.listAudit("Proposal", proposal.proposalId),
    repository.listAudit("Task", proposal.taskId)
  ]);
  const statuses = own.flatMap((entry) => {
    const before = (entry.before as Partial<Proposal> | undefined)?.status;
    const status = (entry.after as Partial<Proposal> | undefined)?.status;
    return status && status !== before
      ? [{ at: entry.timestamp, by: nameOf(users, entry.actorUserId), status }]
      : [];
  });
  const assignments = task.flatMap((entry) => {
    const before = (entry.before as TaskRecord | undefined)?.assigneeIds;
    const after = (entry.after as TaskRecord | undefined)?.assigneeIds;
    if (!before || !after || before.join() === after.join()) {
      return [];
    }

    return [
      {
        at: entry.timestamp,
        by: nameOf(users, entry.actorUserId),
        assignees: after.map((userId) => nameOf(users, userId)),
        tookItOn: !before.includes(entry.actorUserId) && after.includes(entry.actorUserId)
      }
    ];
  });

  return [...statuses, ...assignments].sort((left, right) => left.at.localeCompare(right.at));
}

async function requireProposal(repository: AppRepository, proposalId: string) {
  const proposal = await repository.findProposal(proposalId);
  if (!proposal) {
    throw notFound("PROPOSAL_NOT_FOUND", "That proposal was not found");
  }

  return proposal;
}

export function createProposalService(
  repository: AppRepository,
  notifications?: NotificationService
) {
  function audit(
    entry: Pick<
      AuditEntry,
      "actorUserId" | "entityType" | "entityId" | "action" | "before" | "after"
    >,
    requestId: string | undefined,
    source: string
  ) {
    return repository.saveAudit({
      ...entry,
      auditId: makeId("audit"),
      timestamp: nowIso(),
      requestContext: { requestId, source }
    });
  }

  /**
   * The record with this email, or a new contact. An existing record is returned untouched:
   * anyone can type anyone's address into the form.
   */
  async function contactFor(
    answers: { name: string; email: string; phone: string },
    requestId: string | undefined
  ): Promise<User> {
    const existing = await repository.findUserByEmail(answers.email);
    if (existing) {
      return existing;
    }

    const now = nowIso();
    const user: User = {
      userId: makeId("user"),
      displayName: await availableDisplayName(repository, answers.name),
      email: answers.email,
      // Only numbers that could be texted are held on a record. The proposal keeps what was typed.
      phone: normalizePhone(answers.phone),
      status: "contact",
      createdAt: now,
      createdBy: "system",
      updatedAt: now
    };
    await repository.saveUser(user);
    await audit(
      {
        actorUserId: "system",
        entityType: "User",
        entityId: user.userId,
        action: "create",
        before: undefined,
        after: user
      },
      requestId,
      "website"
    );
    return user;
  }

  /** Closes the form, and tells organizers if this was the request that did it. */
  async function closeAfter(
    reason: "hourly_limit" | "daily_limit",
    epoch: number,
    requestId: string | undefined
  ) {
    const intake: ProposalIntake = { open: false, epoch, reason, changedAt: nowIso() };
    if (!(await repository.closeProposalIntake(intake))) {
      return;
    }

    try {
      await audit(
        {
          actorUserId: "system",
          entityType: "ProposalIntake",
          entityId: "website",
          action: "close",
          before: { open: true },
          after: intake
        },
        requestId,
        "website"
      );
      const period = reason === "hourly_limit" ? "hourly" : "daily";
      await notifications?.queueProposalsClosedNotifications(
        `The website's proposal form closed itself after passing the ${period} limit. Check the Proposals page, and reopen it there.`
      );
    } catch (error) {
      console.error("Could not record that proposals closed", error);
    }
  }

  async function intakeView(intake: ProposalIntake | undefined) {
    const by = intake?.changedBy ? await repository.findUserById(intake.changedBy) : undefined;
    return {
      ok: true as const,
      intake: {
        open: isOpen(intake),
        reason: intake?.reason,
        changedAt: intake?.changedAt,
        changedByName: by?.displayName
      }
    };
  }

  return {
    /** Whether the website should show its form. */
    async isOpen(): Promise<boolean> {
      return isOpen(await repository.findProposalIntake());
    },

    async getIntake(context: AppRequestContext) {
      requireOrganizer(context);
      return intakeView(await repository.findProposalIntake());
    },

    async setIntake(context: AppRequestContext, body: unknown) {
      requireOrganizer(context);
      const open = optionalBoolean(optionalRecord(body, "body")?.open, "open");
      if (open === undefined) {
        throw badRequest("VALIDATION_FAILED", "Field 'open' is required");
      }
      const current = await repository.findProposalIntake();
      if (open === isOpen(current)) {
        return intakeView(current);
      }

      const intake: ProposalIntake = {
        open,
        epoch: (current?.epoch ?? 0) + (open ? 1 : 0),
        reason: "organizer",
        changedAt: nowIso(),
        changedBy: context.actor.userId
      };
      await repository.saveProposalIntake(intake);
      await audit(
        {
          actorUserId: context.actor.userId,
          entityType: "ProposalIntake",
          entityId: "website",
          action: open ? "reopen" : "close",
          before: current ?? { open: true },
          after: intake
        },
        context.requestId,
        "app"
      );
      return intakeView(intake);
    },

    /** From the public website, so nothing about it is trusted and nothing is given back. */
    async submit(body: unknown, request: { ip?: string; requestId?: string }): Promise<void> {
      // First, so that a closed form costs one read.
      const intake = await repository.findProposalIntake();
      if (!isOpen(intake)) {
        throw closedError();
      }

      // A field people can't see. A bot that fills it in is told all went well.
      if (optionalRecord(body, "body")?.leaveBlank) {
        return;
      }

      const answers = parseProposalAnswers(body);
      const epoch = intake?.epoch ?? 0;
      const passed = await claimAllowance(repository, request.ip, epoch);
      if (passed) {
        await closeAfter(passed, epoch, request.requestId);
        throw closedError();
      }
      const user = await contactFor(answers, request.requestId);

      const now = nowIso();
      const proposalId = makeId("proposal");
      const task: TaskRecord = {
        taskId: makeId("task"),
        eventId: GENERAL_EVENT_ID,
        title: `Review proposal: ${answers.title}`,
        description: `From ${answers.name}. Review it and follow up with them.`,
        actionType: "review_proposal",
        generatorId: `proposal-review:${proposalId}`,
        assigneeIds: [],
        eligibleRoles: ["organizer"],
        assignmentMode: "claimable",
        // No due date, so that nobody is reminded over and over about an unclaimed one.
        reminderPolicy: "default",
        status: "open",
        visibility: "eligible_and_organizers",
        createdAt: now,
        createdBy: "system",
        updatedAt: now
      };
      const proposal: Proposal = {
        ...answers,
        proposalId,
        userId: user.userId,
        status: "new",
        taskId: task.taskId,
        submittedAt: now,
        updatedAt: now
      };
      await repository.saveProposal(proposal);
      await repository.saveTask(task);
      await audit(
        {
          actorUserId: "system",
          entityType: "Task",
          entityId: task.taskId,
          action: "create",
          before: undefined,
          after: task
        },
        request.requestId,
        "website"
      );

      try {
        // Angle brackets are how Slack writes links and mentions.
        const plain = (value: string) => value.replace(/[<>]/g, "");
        await notifications?.queueNewTaskNotifications(
          task,
          `New proposal to review from ${plain(answers.name)}: ${plain(answers.title)}`
        );
      } catch (error) {
        // The proposal is saved, so an error here must not ask them to send it again.
        console.error("Could not queue notifications of a proposal", error);
      }
    },

    async list(context: AppRequestContext, query: Record<string, string | undefined>) {
      requireOrganizer(context);
      const proposals = (await repository.listProposals()).filter(
        (proposal) => !query.userId || proposal.userId === query.userId
      );
      const [users, tasks] = await Promise.all([
        usersById(repository),
        repository.listTasksForEvent(GENERAL_EVENT_ID)
      ]);
      const byId = new Map(tasks.map((task) => [task.taskId, task]));
      return {
        ok: true as const,
        proposals: proposals.map((entry) => view(entry, users, byId.get(entry.taskId)))
      };
    },

    async get(context: AppRequestContext, proposalId: string) {
      requireOrganizer(context);
      const proposal = await requireProposal(repository, proposalId);
      const [users, task] = await Promise.all([
        usersById(repository),
        repository.findTaskById(proposal.taskId)
      ]);
      return {
        ok: true as const,
        proposal: view(proposal, users, task),
        history: await historyOf(repository, proposal, users)
      };
    },

    /** Only the status is changed. The answers stay as they were sent. */
    async patch(context: AppRequestContext, proposalId: string, body: unknown) {
      requireOrganizer(context);
      const current = await requireProposal(repository, proposalId);
      const status = assertEnumValue(
        optionalRecord(body, "body")?.status,
        "status",
        proposalStatuses
      );
      if (status === current.status) {
        return { ok: true as const, proposal: current };
      }

      const updated: Proposal = { ...current, status, updatedAt: nowIso() };
      await repository.saveProposal(updated);
      await audit(
        {
          actorUserId: context.actor.userId,
          entityType: "Proposal",
          entityId: proposalId,
          action: "update",
          before: { status: current.status },
          after: { status }
        },
        context.requestId,
        "app"
      );
      const task = await repository.findTaskById(current.taskId);
      // Whoever moves it on has handled it.
      if (task && status !== "new") {
        await takeOnIfNobodyHas(repository, context, task);
      }
      await syncActionTasks({
        repository,
        actorUserId: context.actor.userId,
        eventId: GENERAL_EVENT_ID,
        type: "review_proposal",
        matches: (entry) => entry.taskId === current.taskId,
        facts: { proposal: updated }
      });

      return { ok: true as const, proposal: updated };
    }
  };
}
