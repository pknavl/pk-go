import type { EventRecord, Role, TaskAssignmentMode, VerificationKind } from "./types";
import { addDays, nowIso } from "../../shared/time";

export interface TaskTemplateDefinition {
  templateId: string;
  title: string;
  description?: string;
  appliesTo: "event" | "presenter_on_event";
  dueOffsetDays: number;
  eligibleRoles: Role[];
  assignmentMode: TaskAssignmentMode;
  verificationKind: VerificationKind;
  reminderPolicy: string;
  targetAnchor?: string;
}

const taskTemplateDefinitions: TaskTemplateDefinition[] = [
  {
    templateId: "event-set-rehearsal-dates",
    title: "Set rehearsal dates",
    description: "Create rehearsal sessions once venue and organizer availability are known.",
    appliesTo: "event",
    dueOffsetDays: -35,
    eligibleRoles: ["organizer"],
    assignmentMode: "assigned",
    verificationKind: "self_attest",
    reminderPolicy: "default"
  },
  {
    templateId: "event-confirm-emcee",
    title: "Confirm emcee",
    description: "Lock the emcee for the event and capture emcee-facing notes.",
    appliesTo: "event",
    dueOffsetDays: -21,
    eligibleRoles: ["organizer"],
    assignmentMode: "assigned",
    verificationKind: "self_attest",
    reminderPolicy: "default"
  },
  {
    templateId: "event-poster-ready",
    title: "Publish poster assets",
    description:
      "Ensure at least one event poster asset exists or explicitly record why it does not.",
    appliesTo: "event",
    dueOffsetDays: -14,
    eligibleRoles: ["organizer"],
    assignmentMode: "assigned",
    verificationKind: "verified",
    reminderPolicy: "default"
  },
  {
    templateId: "presenter-submit-bio",
    title: "Submit your bio",
    description: "Provide the bio used by organizers and the program.",
    appliesTo: "presenter_on_event",
    dueOffsetDays: -14,
    eligibleRoles: ["presenter"],
    assignmentMode: "assigned",
    verificationKind: "self_attest",
    reminderPolicy: "default",
    targetAnchor: "profile"
  },
  {
    templateId: "presenter-submit-photo",
    title: "Submit your headshot",
    description: "Upload or confirm the headshot we should use for the event.",
    appliesTo: "presenter_on_event",
    dueOffsetDays: -14,
    eligibleRoles: ["presenter"],
    assignmentMode: "assigned",
    verificationKind: "self_attest",
    reminderPolicy: "default",
    targetAnchor: "profile"
  },
  {
    templateId: "presenter-rsvp-rehearsals",
    title: "RSVP to rehearsals",
    description: "Update your rehearsal attendance status for this event.",
    appliesTo: "presenter_on_event",
    dueOffsetDays: -10,
    eligibleRoles: ["presenter"],
    assignmentMode: "assigned",
    verificationKind: "self_attest",
    reminderPolicy: "default",
    targetAnchor: "rsvp"
  }
];

export function eventTaskTemplates(): TaskTemplateDefinition[] {
  return taskTemplateDefinitions.filter((template) => template.appliesTo === "event");
}

export function presenterTaskTemplates(): TaskTemplateDefinition[] {
  return taskTemplateDefinitions.filter(
    (template) =>
      template.appliesTo === "presenter_on_event" &&
      // RSVP tasks are created by their own sync, once there is a rehearsal to answer.
      template.templateId !== "presenter-rsvp-rehearsals"
  );
}

/** Templated tasks prepare for an event, so they expire once its day is over. */
export function computeTaskExpiry(event: EventRecord): string {
  return addDays(event.date, 1);
}

export function computeTaskDueDate(event: EventRecord, dueOffsetDays: number): string {
  return addDays(event.date, dueOffsetDays);
}

const initialReminderOffsets = [-7, -2, 0, 1, 3];

/** The first reminder still ahead for a due date, and its place in the reminder sequence. */
export function computeReminderSchedule(
  dueDate: string | undefined,
  after = nowIso()
): {
  nextReminderAt: string | undefined;
  reminderStepIndex: number;
} {
  for (const [index, offset] of initialReminderOffsets.entries()) {
    const candidate = dueDate ? addDays(dueDate, offset) : undefined;
    if (candidate && candidate > after) {
      return { nextReminderAt: candidate, reminderStepIndex: index };
    }
  }

  return { nextReminderAt: undefined, reminderStepIndex: 0 };
}

export function computeInitialReminderAt(dueDate: string | undefined): string | undefined {
  return computeReminderSchedule(dueDate).nextReminderAt;
}
