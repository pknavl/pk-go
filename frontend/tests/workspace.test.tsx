import "./support/mocks";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import apiMock from "./support/apiMock";
import { grant, heading, renderApp, resetMocks, signInAs } from "./support/render";

const select = (label: string, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });

/** A bios-due task for each of eight presenters, five of them done. */
async function eightBioTasks() {
  const response = await apiMock.getEventDashboard();
  const tasks = Array.from({ length: 8 }, (_, index) => ({
    ...response.dashboard.tasks[0]!,
    taskId: `bio-${index}`,
    templateId: "presenter-submit-bio",
    title: "Submit your bio",
    subjectUserId: `presenter-${index}`,
    assigneeIds: [`presenter-${index}`],
    dueDate: "2026-03-10T00:00:00.000Z",
    status: index < 5 ? "completed" : "open"
  }));
  apiMock.getEventDashboard.mockResolvedValue({
    ...response,
    dashboard: { ...response.dashboard, tasks: tasks as any }
  });
}

/** The mock's task is undated; this gives it a due date. */
async function datedTask() {
  const response = await apiMock.getEventDashboard();
  const task = { ...response.dashboard.tasks[0]!, dueDate: "2026-02-20T12:00:00.000Z" };
  apiMock.getEventDashboard.mockResolvedValue({
    ...response,
    dashboard: { ...response.dashboard, tasks: [task] as any }
  });
}

describe("home, tasks and calendar", () => {
  beforeEach(async () => {
    resetMocks();
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-03-01T12:00:00"));
    await signInAs([grant("organizer")]);
    return () => {
      vi.useRealTimers();
    };
  });

  it("shows my open tasks and upcoming events on Home", async () => {
    const response = await apiMock.getEventDashboard();
    const mine = { ...response.dashboard.tasks[0]!, title: "Order food", assigneeIds: ["user-1"] };
    apiMock.getEventDashboard.mockResolvedValue({
      ...response,
      dashboard: { ...response.dashboard, tasks: [...response.dashboard.tasks, mine] as any }
    });
    renderApp();

    const tasks = (await heading("My open tasks")).closest("section")!;
    expect(within(tasks).getByText("Order food")).toBeInTheDocument();
    expect(within(tasks).queryByText("Set rehearsal dates")).not.toBeInTheDocument();
    const upcoming = screen.getByRole("heading", { name: "Upcoming events" }).closest("section")!;
    expect(within(upcoming).getByRole("link", { name: /Vol\. 42/ })).toBeInTheDocument();
  });

  it("filters between my tasks and everyone's", async () => {
    renderApp("/tasks");
    await heading("Tasks");
    expect(await screen.findByText("No tasks match these filters.")).toBeInTheDocument();

    select("Show", "all");
    expect(screen.getByText("Set rehearsal dates")).toBeInTheDocument();

    select("Status", "completed");
    expect(screen.getByText("0 task(s)")).toBeInTheDocument();

    select("Status", "open");
    fireEvent.change(screen.getByLabelText("Search"), { target: { value: "rehearsal" } });
    expect(screen.getByText("1 task(s)")).toBeInTheDocument();
  });

  it("offers to undo a completed task", async () => {
    renderApp("/tasks?scope=all");

    fireEvent.click(await screen.findByRole("button", { name: "Complete" }));
    fireEvent.click(await screen.findByRole("button", { name: "Undo" }));

    await screen.findByText("Task restored");
    expect(apiMock.patchTask).toHaveBeenCalledWith(
      expect.objectContaining({ taskId: "task-1", body: { status: "open" } })
    );
  });

  it("offers the action, not a checkbox, for a task that needs one", async () => {
    const response = await apiMock.getEventDashboard();
    const task = {
      ...response.dashboard.tasks[0]!,
      templateId: "presenter-submit-bio",
      action: {
        type: "submit_bio",
        label: "Add bio",
        href: "/profile",
        performedBy: "assignee",
        completesWhen: "it is done"
      },
      subjectUserId: "user-1",
      assigneeIds: ["user-1"]
    };
    apiMock.getEventDashboard.mockResolvedValue({
      ...response,
      dashboard: { ...response.dashboard, tasks: [task] as any }
    });
    renderApp("/tasks?scope=all");

    expect(await screen.findByRole("link", { name: "Add bio" })).toHaveAttribute(
      "href",
      "/profile"
    );
    expect(screen.queryByRole("button", { name: "Complete" })).not.toBeInTheDocument();
  });

  it("shows a presenter their own picture, and cuts a long description short", async () => {
    await signInAs([grant("presenter")]);
    const response = await apiMock.getEventDashboard();
    const description = "Upload or confirm the headshot. ".repeat(5).trim();
    const task = { ...response.dashboard.tasks[0]!, assigneeIds: ["user-1"], description };
    apiMock.listEventTasks.mockImplementation(async (input) => ({
      ok: true,
      tasks: input?.eventId === "general" ? [] : [task]
    }));
    renderApp("/tasks");

    const short = await screen.findByRole("button", { name: description });
    expect(short.textContent).toMatch(/…$/);
    expect(short.textContent!.length).toBeLessThanOrEqual(91);
    const row = short.closest("tr")!;
    expect(within(row).queryByText("user-1")).not.toBeInTheDocument();
    expect(within(row).getByRole("button", { name: "Alex Organizer" })).toBeInTheDocument();
  });

  it("completes, claims and dismisses a task", async () => {
    const response = await apiMock.getEventDashboard();
    const task = {
      ...response.dashboard.tasks[0]!,
      assignmentMode: "claimable",
      dueDate: "2026-02-20T12:00:00.000Z"
    };
    apiMock.getEventDashboard.mockResolvedValue({
      ...response,
      dashboard: { ...response.dashboard, tasks: [task] }
    });
    renderApp("/tasks?scope=all");
    await screen.findByText("Set rehearsal dates");
    const press = async (name: string) => {
      const button = screen.getByRole("button", { name });
      await waitFor(() => expect(button).toBeEnabled());
      fireEvent.click(button);
    };

    await press("Claim");
    await screen.findByText("Task claimed");
    await press("Complete");
    await screen.findByText("Task completed");
    await press("Dismiss");
    await screen.findByText("Task dismissed");

    expect(apiMock.claimTask).toHaveBeenCalledWith(expect.objectContaining({ taskId: "task-1" }));
    expect(apiMock.completeTask).toHaveBeenCalled();
    expect(apiMock.dismissTask).toHaveBeenCalled();
  });

  it("edits a task, sending only what changed", async () => {
    await datedTask();
    renderApp("/tasks?scope=all");
    fireEvent.click(await screen.findByRole("button", { name: "Set rehearsal dates" }));
    const dialog = within(await screen.findByRole("dialog", { name: "Edit task" }));
    fireEvent.change(dialog.getByLabelText("Due date (optional)"), { target: { value: "" } });
    fireEvent.click(dialog.getByRole("button", { name: "Save" }));

    await screen.findByText("Task updated");
    expect(apiMock.patchTask).toHaveBeenCalledWith(
      expect.objectContaining({ taskId: "task-1", body: { dueDate: "" } })
    );
  });

  it("offers no snooze before a task is due, only editing", async () => {
    const response = await apiMock.getEventDashboard();
    const task = { ...response.dashboard.tasks[0]!, dueDate: "2026-03-02T12:00:00.000Z" };
    apiMock.getEventDashboard.mockResolvedValue({
      ...response,
      dashboard: { ...response.dashboard, tasks: [task] as any }
    });
    renderApp("/tasks?scope=all");

    await screen.findByRole("button", { name: "Edit" });
    expect(screen.queryByRole("button", { name: "Snooze" })).not.toBeInTheDocument();
  });

  it("offers no snooze for a task without a due date", async () => {
    // The mock's task has no due date.
    renderApp("/tasks?scope=all");

    await screen.findByRole("button", { name: "Complete" });
    expect(screen.getByRole("button", { name: "Dismiss" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Snooze" })).not.toBeInTheDocument();
    expect(screen.getByRole("cell", { name: "—" })).toBeInTheDocument();

    select("Status", "overdue");
    expect(screen.getByText("0 task(s)")).toBeInTheDocument();
  });

  it("edits an undated task without giving it a date, or adds one", async () => {
    renderApp("/tasks?scope=all");
    const save = async (label: string, value: string) => {
      fireEvent.click(await screen.findByRole("button", { name: "Edit" }));
      const dialog = within(await screen.findByRole("dialog", { name: "Edit task" }));
      fireEvent.change(dialog.getByLabelText(label), { target: { value } });
      fireEvent.click(dialog.getByRole("button", { name: "Save" }));
      await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    };

    await save("Title", "Pick dates");
    expect(apiMock.patchTask).toHaveBeenLastCalledWith(
      expect.objectContaining({ body: { title: "Pick dates" } })
    );

    await save("Due date (optional)", "2026-04-02");
    expect(apiMock.patchTask).toHaveBeenLastCalledWith(
      expect.objectContaining({ body: { dueDate: "2026-04-02T12:00:00.000Z" } })
    );
  });

  it("creates a task without a due date", async () => {
    renderApp("/tasks");
    const button = await screen.findByRole("button", { name: "New task" });
    await waitFor(() => expect(button).toBeEnabled());
    fireEvent.click(button);
    const dialog = within(await screen.findByRole("dialog", { name: "New task" }));
    fireEvent.change(dialog.getByLabelText("Title"), { target: { value: "Book food truck" } });
    fireEvent.click(dialog.getByRole("button", { name: "Create Task" }));

    await waitFor(() => expect(apiMock.createEventTask).toHaveBeenCalled());
    expect(apiMock.createEventTask).toHaveBeenCalledWith(
      expect.objectContaining({ body: expect.objectContaining({ dueDate: undefined }) })
    );
  });

  it("answers an RSVP task instead of ticking it off", async () => {
    const response = await apiMock.getEventDashboard();
    const task = {
      ...response.dashboard.tasks[0]!,
      templateId: "presenter-rsvp-rehearsals",
      action: {
        type: "rsvp",
        label: "Open RSVP",
        href: "/presentations/event-1/rsvp",
        performedBy: "assignee",
        completesWhen: "it is done",
        revisitable: true
      },
      subjectUserId: "user-1",
      assigneeIds: ["user-1"]
    };
    apiMock.getEventDashboard.mockResolvedValue({
      ...response,
      dashboard: { ...response.dashboard, tasks: [task] as any }
    });
    renderApp("/tasks");

    const link = await screen.findByRole("link", { name: "Open RSVP" });
    expect(screen.queryByRole("button", { name: "Complete" })).not.toBeInTheDocument();
    fireEvent.click(link);
    await heading("RSVP");
    const answer = within(
      await screen.findByRole("radiogroup", { name: "Attending rehearsal 1?" })
    );
    fireEvent.click(answer.getByRole("radio", { name: "Yes" }));
    expect(answer.getByRole("radio", { name: "Yes" })).toBeChecked();
    fireEvent.change(screen.getByLabelText("Note for organizers about rehearsal 1"), {
      target: { value: "Late" }
    });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));

    await screen.findByText("RSVP saved");
    expect(apiMock.putMyRsvp).toHaveBeenCalledWith(
      expect.objectContaining({
        body: {
          rsvpBySession: { "session-1": "yes" },
          rsvpNotesBySession: { "session-1": "Late" }
        }
      })
    );
  });

  it("files a task past its expiry under Expired, with nothing left to do", async () => {
    const response = await apiMock.getEventDashboard();
    const task = { ...response.dashboard.tasks[0]!, expiresAt: "2026-02-01T00:00:00.000Z" };
    apiMock.getEventDashboard.mockResolvedValue({
      ...response,
      dashboard: { ...response.dashboard, tasks: [task] as any }
    });
    renderApp("/tasks?scope=all");

    expect(await screen.findByText("No tasks match these filters.")).toBeInTheDocument();
    select("Status", "expired");
    expect(screen.getByText("1 task(s)")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Complete" })).not.toBeInTheDocument();
  });

  it("holds a new user on their profile until they answer about diet", async () => {
    await signInAs([grant("organizer")], { dietaryRestrictions: undefined });
    renderApp("/tasks");

    await heading("Profile");
    const save = screen.getByRole("button", { name: "Save Profile" });
    expect(save).toBeDisabled();
    const none = screen.getByRole("checkbox", { name: "None" });
    expect(none).toHaveAttribute("aria-invalid", "true");
    fireEvent.click(none);
    expect(none).not.toHaveAttribute("aria-invalid");
    expect(save).toBeEnabled();
    fireEvent.click(save);

    await waitFor(() =>
      expect(apiMock.patchMe).toHaveBeenCalledWith(
        expect.objectContaining({ body: expect.objectContaining({ dietaryRestrictions: "" }) })
      )
    );
  });

  it("lets an RSVP be changed from the calendar", async () => {
    vi.setSystemTime(new Date("2026-09-01T12:00:00"));
    renderApp("/calendar");
    fireEvent.click((await screen.findAllByTitle(/Vol\. 42/))[0]!);
    fireEvent.click(await screen.findByRole("link", { name: "RSVP" }));
    await heading("RSVP");
    const answer = within(
      await screen.findByRole("radiogroup", { name: "Attending rehearsal 1?" })
    );
    fireEvent.click(answer.getByRole("radio", { name: "No" }));
    expect(answer.getByRole("radio", { name: "No" })).toBeChecked();
    fireEvent.click(screen.getByRole("button", { name: "Save" }));

    await screen.findByText("RSVP saved");
    expect(apiMock.putMyRsvp).toHaveBeenCalled();
  });

  it("shows when an event starts and ends", async () => {
    vi.setSystemTime(new Date("2026-09-01T12:00:00"));
    const response = await apiMock.listEvents();
    apiMock.listEvents.mockResolvedValue({
      ...response,
      events: response.events.map((event) => ({
        ...event,
        eventStartTime: "19:30",
        eventEndTime: "21:30"
      }))
    });
    renderApp("/calendar");
    fireEvent.click(await screen.findByTitle(/^PechaKucha Night Vol\. 42/));

    expect(await screen.findByRole("dialog")).toHaveTextContent(/7:30\sPM – 9:30\sPM/);
  });

  it("shows on the calendar whether the user is going", async () => {
    vi.setSystemTime(new Date("2026-09-01T12:00:00"));
    const response = await apiMock.getMyRsvp();
    apiMock.getMyRsvp.mockResolvedValue({
      ...response,
      rsvp: { ...response.rsvp, rsvpBySession: { "event:event-1": "no" } as any }
    });
    renderApp("/calendar");

    expect(await screen.findByTitle(/Vol\. 42.*not going/)).toBeInTheDocument();
  });

  it("reports a failed task action", async () => {
    apiMock.completeTask.mockRejectedValueOnce(new Error("Verification note required"));
    renderApp("/tasks?scope=all");
    fireEvent.click(await screen.findByRole("button", { name: "Complete" }));

    expect(await screen.findByRole("alert")).toHaveTextContent("Verification note required");
  });

  it("creates a task with an assignee", async () => {
    renderApp("/tasks");
    const button = await screen.findByRole("button", { name: "New task" });
    await waitFor(() => expect(button).toBeEnabled());
    fireEvent.click(button);
    const dialog = within(await screen.findByRole("dialog", { name: "New task" }));
    const set = (label: string, value: string) =>
      fireEvent.change(dialog.getByLabelText(label), { target: { value } });
    set("Event", "event-1");
    set("Title", "Book food truck");
    set("Due date (optional)", "2026-08-18");
    set("Assignee", "user-1");
    fireEvent.click(dialog.getByRole("button", { name: "Create Task" }));

    await waitFor(() =>
      expect(apiMock.createEventTask).toHaveBeenCalledWith(
        expect.objectContaining({
          eventId: "event-1",
          body: expect.objectContaining({
            title: "Book food truck",
            dueDate: "2026-08-18T12:00:00.000Z",
            assigneeIds: ["user-1"],
            assignmentMode: "assigned"
          })
        })
      )
    );
  });

  it("creates a general task that belongs to no event", async () => {
    renderApp("/tasks");
    const button = await screen.findByRole("button", { name: "New task" });
    await waitFor(() => expect(button).toBeEnabled());
    fireEvent.click(button);
    const dialog = within(await screen.findByRole("dialog", { name: "New task" }));
    fireEvent.change(dialog.getByLabelText("Title"), { target: { value: "Renew domain" } });
    fireEvent.click(dialog.getByRole("button", { name: "Create Task" }));

    await waitFor(() =>
      expect(apiMock.createEventTask).toHaveBeenCalledWith(
        expect.objectContaining({ eventId: "general" })
      )
    );
  });

  it("rolls like tasks into one calendar entry with a count", async () => {
    await eightBioTasks();
    renderApp("/calendar");

    const entry = await screen.findByTitle("Submit your bio (3)");
    expect(entry.closest("[data-day]")).toHaveAttribute("data-day", "2026-03-10");
    expect(screen.getAllByTitle(/Submit your bio/)).toHaveLength(1);

    fireEvent.click(screen.getByRole("checkbox", { name: "Include completed" }));
    expect(screen.getByTitle("Submit your bio (5/8)")).toBeInTheDocument();

    fireEvent.click(screen.getByTitle("Submit your bio (5/8)"));
    const dialog = await screen.findByRole("dialog", { name: "Submit your bio (5/8)" });
    expect(within(dialog).getAllByRole("listitem")).toHaveLength(8);
    expect(within(dialog).getByRole("link", { name: "Open event" })).toHaveAttribute(
      "href",
      "/events/event-1/tasks"
    );
  });

  it("filters the calendar by kind and moves between months", async () => {
    await eightBioTasks();
    renderApp("/calendar");
    await screen.findByTitle("Submit your bio (3)");

    fireEvent.click(screen.getByRole("checkbox", { name: "Tasks" }));
    expect(screen.queryByTitle(/Submit your bio/)).not.toBeInTheDocument();

    select("View", "agenda");
    expect(screen.getByText("Nothing scheduled this month.")).toBeInTheDocument();
    for (let month = 3; month < 9; month++) {
      fireEvent.click(screen.getByRole("button", { name: "Next month" }));
    }
    expect(screen.getByTitle("PechaKucha Night Vol. 42")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Previous month" }));
    expect(screen.getByTitle("Rehearsal 1 · PechaKucha Night Vol. 42")).toBeInTheDocument();
  });

  it("loads a volunteer's events from their grants without organizer requests", async () => {
    await signInAs([grant("volunteer", "event-9")]);
    apiMock.listPresenterMeEvents.mockResolvedValue({ ok: true, events: [] });
    apiMock.listEventTasks.mockImplementation(async (input) => ({
      ok: true,
      tasks:
        input?.eventId === "general"
          ? []
          : [
              {
                taskId: "task-v",
                eventId: "event-9",
                title: "Set out chairs",
                assigneeIds: ["user-1"],
                assignmentMode: "assigned",
                status: "open"
              }
            ]
    }));
    renderApp("/tasks");

    expect(await screen.findByText("Set out chairs")).toBeInTheDocument();
    expect(screen.getByRole("cell", { name: "Volunteer Night" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "New task" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Dismiss" })).not.toBeInTheDocument();
    expect(apiMock.listEvents).not.toHaveBeenCalled();
    expect(apiMock.listUsers).not.toHaveBeenCalled();
  });

  it("still shows other events when one cannot be loaded", async () => {
    const { events } = await apiMock.listEvents();
    apiMock.listEvents.mockResolvedValue({
      ok: true,
      events: [...events, { ...events[0]!, eventId: "event-2" }]
    });
    const response = await apiMock.getEventDashboard();
    apiMock.getEventDashboard
      .mockReset()
      .mockResolvedValueOnce(response)
      .mockRejectedValueOnce(new Error("boom"));
    renderApp("/tasks?scope=all");

    expect(await screen.findByText("1 event(s) could not be loaded.")).toBeInTheDocument();
    expect(screen.getByText("Set rehearsal dates")).toBeInTheDocument();
  });
});
