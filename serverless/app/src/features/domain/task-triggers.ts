import { badRequest } from "../../shared/app-error";
import { assertEnumValue, optionalRecord } from "../../shared/validation";
import { computeTaskExpiry } from "./task-templates";
import type { EventRecord, SessionRecord } from "./types";

/*
 * A triggered task is a standing instruction: what the task says, when it fires, when it is due
 * and who gets it. It fires once for each event or rehearsal it concerns, and for a group, once
 * for each person in it.
 */

export const triggerTypes = [
  "event_created",
  "rehearsal_scheduled",
  "before_event",
  "before_rehearsal",
  "after_event",
  "after_rehearsal"
] as const;
export const offsetUnits = ["hours", "days"] as const;
// "before" the start of the event or rehearsal, "after" its end, or after the task is made.
export const dueBases = ["before", "after", "firing"] as const;
export const audienceKinds = ["claimable", "assigned", "presenters", "organizers"] as const;

export type TriggerType = (typeof triggerTypes)[number];
export type OffsetUnit = (typeof offsetUnits)[number];

export interface Offset {
  amount: number;
  unit: OffsetUnit;
}

export interface TriggerWhen {
  type: TriggerType;
  /** On the "before" and "after" types. */
  offset?: Offset;
}

export interface TriggerDue extends Offset {
  relativeTo: (typeof dueBases)[number];
}

export type TriggerAudience =
  | { kind: "claimable" }
  | { kind: "assigned"; assigneeIds: string[] }
  | { kind: "presenters" }
  | { kind: "organizers" };

export interface TaskTrigger {
  triggerId: string;
  title: string;
  description?: string;
  when: TriggerWhen;
  /** Absent for a task with no due date. */
  due?: TriggerDue;
  audience: TriggerAudience;
  enabled: boolean;
  /** "After" types fire for no moment before this: when made, resumed or retimed. */
  activeSince: string;
  createdAt: string;
  createdBy: string;
  updatedAt: string;
}

/** What a task made by a trigger keeps, so that its dates can follow a rescheduling. */
export interface TaskTriggerStamp {
  triggerId: string;
  /** One of a task each for a group, so it stays with the person it was made for. */
  oneEach?: boolean;
  /** Set when it fired for a rehearsal. */
  sessionId?: string;
  firedAt: string;
  due?: TriggerDue;
  /** The dates as last calculated. A task that no longer matches was changed by hand. */
  dueDate?: string;
  expiresAt?: string;
}

/** A task that is one person's own cannot be reassigned or made claimable. */
export const isPersonal = (task: { subjectUserId?: string; trigger?: TaskTriggerStamp }) =>
  Boolean(task.subjectUserId || task.trigger?.oneEach);

export const isGroup = (kind: TriggerAudience["kind"]) =>
  kind === "presenters" || kind === "organizers";

/** How far back an "after" trigger looks, so that missed runs are made up. */
export const LOOKBACK_HOURS = 24;

const MAX_DAYS = 365;

/** The venues are in Asheville, and event and session times are local to it. */
const TIME_ZONE = "America/New_York";
const DEFAULT_START = "19:30";
const DEFAULT_END = "21:30";
const HOUR = 60 * 60 * 1000;

const wallClock = new Intl.DateTimeFormat("en-CA", {
  timeZone: TIME_ZONE,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
  hourCycle: "h23"
});

/** The venue's day (YYYY-MM-DD) and time (HH:mm) at an instant. */
function localParts(instant: number) {
  const part = Object.fromEntries(
    wallClock.formatToParts(instant).map(({ type, value }) => [type, value])
  );
  return {
    day: `${part.year}-${part.month}-${part.day}`,
    time: `${part.hour}:${part.minute}`
  };
}

function offsetAt(instant: number): number {
  const { day, time } = localParts(instant);
  return Date.parse(`${day}T${time}:00.000Z`) - Math.floor(instant / 60_000) * 60_000;
}

/** The instant of a venue-local day and time. */
export function venueInstant(day: string, time: string): number {
  const asUtc = Date.parse(`${day}T${time.padStart(5, "0")}:00.000Z`);
  const guess = asUtc - offsetAt(asUtc);
  return asUtc - offsetAt(guess);
}

/** Days keep the venue's clock time across a daylight saving change; hours are elapsed time. */
export function shift(instant: number, { amount, unit }: Offset, direction: 1 | -1): number {
  if (unit === "hours") {
    return instant + direction * amount * HOUR;
  }

  const { day, time } = localParts(instant);
  const moved = new Date(`${day}T00:00:00.000Z`);
  moved.setUTCDate(moved.getUTCDate() + direction * amount);
  return venueInstant(moved.toISOString().slice(0, 10), time);
}

// A bare date is stored as midnight or noon UTC.
const DATE_ONLY = /^\d{4}-\d{2}-\d{2}(T(00|12):00:00(\.000)?Z)?$/;

function venueDay(date: string): string {
  return DATE_ONLY.test(date) ? date.slice(0, 10) : localParts(Date.parse(date)).day;
}

/** The event or rehearsal a trigger fires for. */
export interface Occasion {
  /** Identifies it for firing once, however often it is rescheduled. */
  key: string;
  sessionId?: string;
  start: number;
  end: number;
  createdAt: string;
}

function span(date: string, startTime: string | undefined, endTime: string | undefined) {
  const day = venueDay(date);
  // Older sessions kept their time only in the date.
  const start =
    startTime || DATE_ONLY.test(date)
      ? venueInstant(day, startTime || DEFAULT_START)
      : Date.parse(date);
  let end = endTime ? venueInstant(day, endTime) : undefined;
  if (end !== undefined && end <= start) {
    end = shift(end, { amount: 1, unit: "days" }, 1);
  }

  return { start, end };
}

export function eventOccasion(event: EventRecord): Occasion {
  const { start, end } = span(
    event.date,
    event.eventStartTime ?? DEFAULT_START,
    event.eventEndTime ?? DEFAULT_END
  );
  return { key: `event:${event.eventId}`, start, end: end!, createdAt: event.createdAt };
}

export function rehearsalOccasion(session: SessionRecord): Occasion {
  const { start, end } = span(session.date, session.startTime, session.endTime);
  return {
    key: `session:${session.sessionId}`,
    sessionId: session.sessionId,
    start,
    end: end ?? start + 2 * HOUR,
    createdAt: session.createdAt
  };
}

export const isRehearsal = (session: SessionRecord) => session.kind.startsWith("rehearsal_");

export const concernsRehearsals = (type: TriggerType) => type.includes("rehearsal");

export const isBeforeType = (type: TriggerType) => type.startsWith("before_");
export const isAfterType = (type: TriggerType) => type.startsWith("after_");

function momentOf(when: TriggerWhen, occasion: Occasion): number {
  if (isBeforeType(when.type)) {
    return shift(occasion.start, when.offset!, -1);
  }

  return isAfterType(when.type)
    ? shift(occasion.end, when.offset!, 1)
    : Date.parse(occasion.createdAt);
}

/** Whether a trigger is due to fire for an occasion now. Firing once is the caller's concern. */
export function isDue(trigger: TaskTrigger, occasion: Occasion, now: number): boolean {
  const moment = momentOf(trigger.when, occasion);
  if (moment > now) {
    return false;
  }

  // Late is better than never, until the occasion is over.
  if (!isAfterType(trigger.when.type)) {
    return now < occasion.end;
  }

  return (
    moment > now - LOOKBACK_HOURS * HOUR &&
    moment >= Date.parse(trigger.activeSince) &&
    // One entered after it was over, as imported ones are, did not end in the app.
    Date.parse(occasion.createdAt) < occasion.end
  );
}

/** Stored times must not look like bare dates, which are read back as a calendar day. */
function timestamp(instant: number): string {
  const stored = new Date(instant).toISOString();
  return DATE_ONLY.test(stored) ? stored.replace(".000Z", ".001Z") : stored;
}

export function dueDateFor(
  due: TriggerDue | undefined,
  occasion: Occasion,
  firedAt: string
): string | undefined {
  if (!due) {
    return undefined;
  }

  const fired = Date.parse(firedAt);
  const instant =
    due.relativeTo === "firing"
      ? shift(fired, due, 1)
      : due.relativeTo === "before"
        ? shift(occasion.start, due, -1)
        : shift(occasion.end, due, 1);
  // It may already be past, as when an event is created at short notice.
  return timestamp(instant);
}

/** Work that prepares for an occasion stops mattering once it is over. */
export function expiryFor(
  type: TriggerType,
  due: TriggerDue | undefined,
  occasion: Occasion,
  event: EventRecord
): string | undefined {
  if (!isBeforeType(type) || due?.relativeTo === "after") {
    return undefined;
  }

  // The same limit as templated tasks, for the event itself.
  return type === "before_event" ? computeTaskExpiry(event) : timestamp(occasion.end);
}

function parseOffset(value: Record<string, unknown>, field: string, least: number): Offset {
  const unit = assertEnumValue(value.unit, `${field}.unit`, offsetUnits);
  const most = unit === "days" ? MAX_DAYS : MAX_DAYS * 24;
  const amount = value.amount;
  if (typeof amount !== "number" || !Number.isInteger(amount) || amount < least || amount > most) {
    throw badRequest(
      "VALIDATION_FAILED",
      `Field '${field}.amount' must be a whole number from ${least} to ${most}`
    );
  }

  return { amount, unit };
}

export function parseWhen(value: unknown): TriggerWhen {
  const record = optionalRecord(value, "when") ?? {};
  const type = assertEnumValue(record.type, "when.type", triggerTypes);
  const offset = optionalRecord(record.offset, "when.offset");
  if (isBeforeType(type)) {
    return { type, offset: parseOffset(offset ?? {}, "when", 1) };
  }

  return isAfterType(type)
    ? { type, offset: offset ? parseOffset(offset, "when", 0) : { amount: 0, unit: "hours" } }
    : { type };
}

export function parseDue(value: unknown): TriggerDue | undefined {
  const record = optionalRecord(value, "due");
  return record
    ? {
        relativeTo: assertEnumValue(record.relativeTo, "due.relativeTo", dueBases),
        ...parseOffset(record, "due", 0)
      }
    : undefined;
}

const hours = ({ amount, unit }: Offset) => (unit === "days" ? amount * 24 : amount);

/** Refuses a due date that would come before the task is made. */
export function assertDueAfterFiring(when: TriggerWhen, due: TriggerDue | undefined): void {
  if (!due) {
    return;
  }

  const tooEarly = isBeforeType(when.type)
    ? due.relativeTo === "before" && hours(due) > hours(when.offset!)
    : isAfterType(when.type) &&
      (due.relativeTo === "before" ||
        (due.relativeTo === "after" && hours(due) < hours(when.offset!)));
  if (tooEarly) {
    throw badRequest("VALIDATION_FAILED", "The task would be due before it is created");
  }
  if (due.relativeTo === "firing" && isBeforeType(when.type)) {
    throw badRequest(
      "VALIDATION_FAILED",
      "Set the due date relative to the event or rehearsal for this trigger"
    );
  }
}
