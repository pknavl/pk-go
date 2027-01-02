import { splitDisplayName } from "../src/lib/names";
import { auditView } from "../src/lib/audit";
import { formatDateTime, formatTime, setTimeFormat } from "../src/lib/dates";
import { formatPhone, isPhone } from "../src/lib/contact";
import { shortEventName } from "../src/lib/format";
import { assignSlots } from "../src/lib/posters";
import { clampCrop, initialCrop } from "../src/lib/crop";
import { afterEach, describe, expect, it } from "vitest";
import type { TaskRecord } from "../src/lib/api";
import { monthDays, rollUpTasks } from "../src/lib/calendar";
import {
  dayKey,
  formatDate,
  fromDateInput,
  fromDateTimeInput,
  fromExpiryInput,
  toDateTimeInput
} from "../src/lib/dates";
import { sanitizeBioHtml } from "../src/lib/sanitize";
import { filterTasks, isOverdue, sortTasks, TaskFilters } from "../src/lib/tasks";

const task = (values: Partial<TaskRecord>): TaskRecord =>
  ({
    taskId: "t",
    eventId: "e1",
    title: "Submit your bio",
    assigneeIds: [],
    assignmentMode: "assigned",
    status: "open",
    dueDate: "2026-03-10T00:00:00.000Z",
    ...values
  }) as TaskRecord;

describe("dates", () => {
  it("keeps a calendar date on its day in any time zone", () => {
    expect(dayKey("2026-03-10T00:00:00.000Z")).toBe("2026-03-10");
    expect(dayKey("2026-03-10T23:59:59.999Z")).toBe("2026-03-10");
    expect(dayKey("2026-03-10")).toBe("2026-03-10");
    expect(formatDate("2026-03-10T00:00:00.000Z")).toMatch(/10/);
  });

  it("converts picker values to stored values", () => {
    expect(fromDateInput("2026-03-10")).toBe("2026-03-10T12:00:00.000Z");
    expect(dayKey(fromDateInput("2026-03-10"))).toBe("2026-03-10");
    expect(fromDateInput("")).toBe("");
    expect(fromExpiryInput("2026-03-10")).toBe("2026-03-10T23:59:59.999Z");
    const instant = "2026-03-10T18:30:00.000Z";
    expect(fromDateTimeInput(toDateTimeInput(instant))).toBe(instant);
  });

  it("copes with missing and malformed values", () => {
    expect(dayKey(undefined)).toBe("");
    expect(dayKey("soon")).toBe("");
    expect(formatDate(undefined)).toBe("—");
    expect(formatDate("soon")).toBe("soon");
    expect(toDateTimeInput("soon")).toBe("");
  });
});

describe("tasks", () => {
  const all: TaskFilters = {
    scope: "all",
    status: "all",
    eventId: "",
    assigneeId: "",
    search: ""
  };
  const tasks = [
    task({ taskId: "mine", assigneeIds: ["me"] }),
    task({ taskId: "about-me", subjectUserId: "me", status: "completed" }),
    task({ taskId: "free", assignmentMode: "claimable", eventId: "e2", title: "Buy ice" })
  ];
  const ids = (filters: Partial<TaskFilters>) =>
    filterTasks(tasks, { ...all, ...filters }, "me").map((item) => item.taskId);

  it("filters by owner, status, event, assignee and words", () => {
    expect(ids({ scope: "mine" })).toEqual(["mine", "about-me"]);
    expect(ids({ scope: "available" })).toEqual(["free"]);
    expect(ids({ status: "open" })).toEqual(["free", "mine"]);
    expect(ids({ status: "completed" })).toEqual(["about-me"]);
    expect(ids({ eventId: "e2" })).toEqual(["free"]);
    expect(ids({ assigneeId: "me" })).toEqual(["mine"]);
    expect(ids({ search: "ICE" })).toEqual(["free"]);
  });

  it("sorts both ways, keeping blanks last", () => {
    const tasks = [
      task({ taskId: "none", dueDate: undefined }),
      task({ taskId: "late", dueDate: "2026-04-01T00:00:00.000Z" }),
      task({ taskId: "soon" })
    ];
    const order = (direction: "asc" | "desc") =>
      sortTasks(tasks, { key: "due", direction }, (item) => item.dueDate ?? "").map(
        (item) => item.taskId
      );

    expect(order("asc")).toEqual(["soon", "late", "none"]);
    expect(order("desc")).toEqual(["late", "soon", "none"]);
  });

  it("shortens numbered nights and leaves other names alone", () => {
    expect(shortEventName("PechaKucha Night Asheville vol 1")).toBe("PKN V1");
    expect(shortEventName("Pecha Kucha Night Vol. 42")).toBe("PKN V42");
    expect(shortEventName("PechaKucha Night: Water")).toBe("PechaKucha Night: Water");
  });

  it("is overdue only when open and past its day", () => {
    expect(isOverdue(task({}), "2026-03-11")).toBe(true);
    expect(isOverdue(task({}), "2026-03-10")).toBe(false);
    expect(isOverdue(task({ status: "completed" }), "2026-03-11")).toBe(false);
  });
});

describe("calendar rollup", () => {
  const bios = Array.from({ length: 8 }, (_, index) =>
    task({ taskId: `${index}`, status: index < 5 ? "completed" : "open" })
  );

  it("counts open instances, or completed out of all", () => {
    expect(rollUpTasks(bios, false)).toMatchObject([{ day: "2026-03-10", badge: "(3)" }]);
    expect(rollUpTasks(bios, true)).toMatchObject([{ badge: "(5/8)" }]);
  });

  it("keeps different days, events and kinds of task apart", () => {
    const rollups = rollUpTasks(
      [
        task({}),
        task({ eventId: "e2" }),
        task({ title: "Submit your headshot" }),
        task({ dueDate: "2026-03-11T00:00:00.000Z" })
      ],
      false
    );

    expect(rollups).toHaveLength(4);
    expect(rollups.every((rollup) => rollup.badge === "")).toBe(true);
  });

  it("drops dismissed, undated and fully completed groups", () => {
    expect(
      rollUpTasks([task({ status: "dismissed" }), task({ dueDate: undefined })], true)
    ).toEqual([]);
    expect(rollUpTasks([task({ status: "completed" })], false)).toEqual([]);
  });

  it("lays out six weeks starting on a Sunday", () => {
    const days = monthDays(2026, 2);
    expect(days).toHaveLength(42);
    expect(days[0]).toBe("2026-03-01");
    expect(days[41]).toBe("2026-04-11");
  });
});

describe("bio sanitizing", () => {
  it("removes scripts and unsupported markup", () => {
    expect(sanitizeBioHtml('<p onclick="x()">Hi<script>x()</script><img src=x></p>')).toBe(
      "<p>Hi</p>"
    );
  });
});

describe("photo crop", () => {
  const wide = { width: 800, height: 400 };

  it("keeps the picture covering the frame, also when turned", () => {
    expect(clampCrop({ ...initialCrop, x: 2, y: 2 }, wide)).toMatchObject({ x: 0.5, y: 0 });
    expect(clampCrop({ ...initialCrop, turns: 1, x: 2, y: 2 }, wide)).toMatchObject({
      x: 0,
      y: 0.5
    });
  });
});

describe("North American phone numbers", () => {
  it.each(["8285550123", "(828) 555-0123", "828.555.0123", "+1 828 555 0123", "1-828-555-0123"])(
    "formats %s",
    (typed) => {
      expect(formatPhone(typed)).toBe("828-555-0123");
    }
  );

  it.each(["555-0123", "+44 20 7946 0958", "+828 555 0123", "128-555-0123", "828-555-012a"])(
    "rejects %s",
    (typed) => {
      expect(isPhone(typed)).toBe(false);
    }
  );
});

describe("poster file names", () => {
  it("places the standard versions and leaves unclear ones alone", () => {
    expect(
      assignSlots(
        ["Vol3_Portrait-Poster.png", "vol3 landscape no text.jpg", "square.png"],
        [undefined]
      )
    ).toEqual(["portrait", "landscape_plain", undefined]);
    expect(assignSlots(["portrait a.png", "portrait b.png"], [])).toEqual([undefined, undefined]);
    expect(assignSlots(["landscape.png"], ["landscape"])).toEqual([undefined]);
  });
});

describe("the chosen time format", () => {
  afterEach(() => setTimeFormat(undefined));

  it("writes every time as chosen, with 12 hours until then", () => {
    expect(formatTime("18:00")).toMatch(/^6:00\sPM$/);
    setTimeFormat("24h");
    expect(formatTime("18:00")).toBe("18:00");
    expect(formatDateTime("2027-01-01T23:30:00.000Z")).toMatch(/\d\d:30$/);
  });
});

describe("audit entries", () => {
  it("keeps the note of an action apart from changes to the record", () => {
    const user = { userId: "u", displayName: "Pat", email: "p@example.org", createdAt: "x" };
    const view = auditView({
      before: user,
      after: { invitationSent: true, email: "p@example.org" }
    } as never);

    expect(view.kind).toBe("details");
    expect(view.fields.map((field) => field.path)).toEqual(["invitationSent", "email"]);
  });
});

describe("splitDisplayName", () => {
  it("reads a first and last name only where there are plainly two", () => {
    expect(splitDisplayName(" Jane  O'Brien ")).toEqual({
      firstName: "Jane",
      lastName: "O'Brien"
    });
    expect(splitDisplayName("Dr Who")).toBeUndefined();
    expect(splitDisplayName("Jane & Joe")).toBeUndefined();
    expect(splitDisplayName("jane_doe")).toBeUndefined();
  });
});
