import type { OffsetUnit, TaskTriggerInput, TaskTriggerRecord, TriggerType } from "./api";

export const taskTabs = [
  { href: "/tasks", name: "Tasks" },
  { href: "/tasks/triggered", name: "Triggered" }
];

type Due = NonNullable<TaskTriggerRecord["due"]>;
export type Audience = TaskTriggerRecord["audience"]["kind"];

export const triggerTypeNames: Record<TriggerType, string> = {
  event_created: "When a PechaKucha Night is created",
  rehearsal_scheduled: "When a rehearsal is scheduled",
  before_event: "Before a PechaKucha Night",
  before_rehearsal: "Before a rehearsal",
  after_event: "After a PechaKucha Night",
  after_rehearsal: "After a rehearsal"
};

export const isBeforeType = (type: TriggerType) => type.startsWith("before_");
export const isAfterType = (type: TriggerType) => type.startsWith("after_");

/** What a due date can be counted from, which depends on the trigger. */
export function dueChoices(type: TriggerType): { value: Due["relativeTo"]; name: string }[] {
  const occasion = type.includes("rehearsal") ? "rehearsal" : "event";
  const firing = { value: "firing" as const, name: "After the task is created" };
  const before = { value: "before" as const, name: `Before the ${occasion}` };
  const after = { value: "after" as const, name: `After the ${occasion}` };
  if (isBeforeType(type)) {
    return [before, after];
  }

  return isAfterType(type) ? [firing, after] : [firing, before, after];
}

/** The parts of a triggered task's form that a one-off task doesn't have. Amounts are as typed. */
export interface Schedule {
  type: TriggerType;
  amount: string;
  unit: OffsetUnit;
  dueBase: Due["relativeTo"] | "";
  dueAmount: string;
  dueUnit: OffsetUnit;
  audience: Audience;
  assigneeIds: string[];
}

export const emptySchedule: Schedule = {
  type: "before_event",
  amount: "7",
  unit: "days",
  dueBase: "",
  dueAmount: "1",
  dueUnit: "days",
  audience: "claimable",
  assigneeIds: []
};

export function scheduleOf({ when, due, audience }: TaskTriggerRecord): Schedule {
  return {
    ...emptySchedule,
    type: when.type,
    ...(when.offset ? { amount: String(when.offset.amount), unit: when.offset.unit } : {}),
    ...(due ? { dueBase: due.relativeTo, dueAmount: String(due.amount), dueUnit: due.unit } : {}),
    audience: audience.kind,
    assigneeIds: audience.kind === "assigned" ? audience.assigneeIds : []
  };
}

export function toTriggerInput(
  text: { title: string; description: string },
  schedule: Schedule
): TaskTriggerInput {
  const { type, dueBase, audience } = schedule;
  return {
    title: text.title,
    description: text.description,
    when:
      isBeforeType(type) || isAfterType(type)
        ? { type, offset: { amount: Number(schedule.amount), unit: schedule.unit } }
        : { type },
    due: dueBase
      ? { relativeTo: dueBase, amount: Number(schedule.dueAmount), unit: schedule.dueUnit }
      : null,
    audience:
      audience === "assigned"
        ? { kind: audience, assigneeIds: schedule.assigneeIds }
        : { kind: audience }
  };
}

const span = ({ amount, unit }: { amount: number; unit: OffsetUnit }) =>
  `${amount} ${amount === 1 ? unit.slice(0, -1) : unit}`;

function whenText({ type, offset }: TaskTriggerRecord["when"]): string {
  const each = type.includes("rehearsal") ? "each rehearsal" : "each PechaKucha Night";
  if (isBeforeType(type)) {
    return `${span(offset!)} before ${each}`;
  }
  if (isAfterType(type)) {
    return offset?.amount ? `${span(offset)} after ${each}` : `After ${each}`;
  }

  return triggerTypeNames[type];
}

function dueText(due: Due | undefined): string {
  if (!due) {
    return "no due date";
  }

  if (due.amount === 0) {
    return { before: "due at the start", after: "due at the end", firing: "due right away" }[
      due.relativeTo
    ];
  }

  return `due ${span(due)} ${due.relativeTo === "firing" ? "later" : due.relativeTo}`;
}

/** For instance "5 days before each PechaKucha Night · due 2 days before · confirmed presenters". */
export function describeTrigger(
  trigger: TaskTriggerRecord,
  nameFor: (userId: string) => string
): string {
  const { audience } = trigger;
  const who =
    audience.kind === "assigned"
      ? audience.assigneeIds.map(nameFor).join(", ")
      : {
          claimable: "claimable",
          presenters: "confirmed presenters",
          organizers: "each organizer"
        }[audience.kind];
  return [whenText(trigger.when), dueText(trigger.due), who].join(" · ");
}
