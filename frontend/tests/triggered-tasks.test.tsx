import "./support/mocks";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";
import apiMock from "./support/apiMock";
import { grant, renderApp, resetMocks, signInAs } from "./support/render";
import { describeTrigger } from "../src/lib/triggers";
import type { TaskTriggerRecord } from "../src/lib/api";

const slides: TaskTriggerRecord = {
  triggerId: "t1",
  title: "Finalize slides",
  when: { type: "before_event", offset: { amount: 5, unit: "days" } },
  due: { relativeTo: "before", amount: 2, unit: "days" },
  audience: { kind: "presenters" },
  enabled: true
};

const listing = (...triggers: TaskTriggerRecord[]) =>
  apiMock.listTaskTriggers.mockResolvedValue({ ok: true, triggers } as never);

const set = (dialog: ReturnType<typeof within>, label: string, value: string) =>
  fireEvent.change(dialog.getByLabelText(label), { target: { value } });

describe("triggered tasks", () => {
  beforeEach(resetMocks);

  it("reads as a sentence", () => {
    expect(describeTrigger(slides, String)).toBe(
      "5 days before each PechaKucha Night · due 2 days before · confirmed presenters"
    );
    expect(
      describeTrigger(
        {
          ...slides,
          when: { type: "event_created" },
          due: { relativeTo: "firing", amount: 1, unit: "days" },
          audience: { kind: "assigned", assigneeIds: ["u1"] }
        },
        () => "Alex"
      )
    ).toBe("When a PechaKucha Night is created · due 1 day later · Alex");
  });

  it("is chosen in the New task dialog", async () => {
    renderApp("/tasks");
    const button = await screen.findByRole("button", { name: "New task" });
    await waitFor(() => expect(button).toBeEnabled());
    fireEvent.click(button);
    const dialog = within(await screen.findByRole("dialog", { name: "New task" }));
    set(dialog, "Type", "triggered");
    expect(dialog.queryByLabelText("Event")).not.toBeInTheDocument();
    set(dialog, "Title", "Finalize slides");
    set(dialog, "How long before", "5");
    set(dialog, "Due", "before");
    set(dialog, "Due offset", "2");
    set(dialog, "Assign to", "presenters");
    fireEvent.click(dialog.getByRole("button", { name: "Create Task" }));

    await waitFor(() =>
      expect(apiMock.createTaskTrigger).toHaveBeenCalledWith(
        expect.objectContaining({
          body: {
            title: "Finalize slides",
            description: "",
            when: slides.when,
            due: slides.due,
            audience: { kind: "presenters" }
          }
        })
      )
    );
    expect(apiMock.createEventTask).not.toHaveBeenCalled();
  });

  it("lists them, and pauses, edits and deletes", async () => {
    listing(slides);
    renderApp("/tasks/triggered");
    expect(
      await screen.findByText(
        "5 days before each PechaKucha Night · due 2 days before · confirmed presenters"
      )
    ).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Pause" }));
    await waitFor(() =>
      expect(apiMock.patchTaskTrigger).toHaveBeenCalledWith(
        expect.objectContaining({ triggerId: "t1", body: { enabled: false } })
      )
    );

    const edit = screen.getByRole("button", { name: "Edit" });
    await waitFor(() => expect(edit).toBeEnabled());
    fireEvent.click(edit);
    const dialog = within(await screen.findByRole("dialog", { name: "Edit triggered task" }));
    set(dialog, "Trigger", "event_created");
    set(dialog, "Assign to", "assigned");
    fireEvent.click(dialog.getByRole("checkbox"));
    fireEvent.click(dialog.getByRole("button", { name: "Save" }));
    await waitFor(() =>
      expect(apiMock.patchTaskTrigger).toHaveBeenCalledWith(
        expect.objectContaining({
          body: expect.objectContaining({
            when: { type: "event_created" },
            audience: { kind: "assigned", assigneeIds: ["user-1"] }
          })
        })
      )
    );

    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    fireEvent.click(screen.getByRole("button", { name: "Delete" }));
    const confirm = within(await screen.findByRole("dialog", { name: "Delete triggered task" }));
    fireEvent.click(confirm.getByRole("button", { name: "Delete" }));
    await waitFor(() =>
      expect(apiMock.deleteTaskTrigger).toHaveBeenCalledWith(
        expect.objectContaining({ triggerId: "t1" })
      )
    );
  });

  it("is closed to those who are not organizers", async () => {
    await signInAs([grant("presenter")]);
    renderApp("/tasks/triggered");

    await waitFor(() => expect(apiMock.getMe).toHaveBeenCalled());
    await waitFor(() =>
      expect(screen.queryByRole("status", { name: /checking|signing/i })).not.toBeInTheDocument()
    );
    expect(screen.queryByRole("link", { name: "Triggered" })).not.toBeInTheDocument();
    expect(apiMock.listTaskTriggers).not.toHaveBeenCalled();
  });
});

describe("after triggers and organizers", () => {
  beforeEach(resetMocks);

  it("reads as a sentence", () => {
    expect(
      describeTrigger(
        {
          ...slides,
          when: { type: "after_rehearsal", offset: { amount: 0, unit: "hours" } },
          due: undefined,
          audience: { kind: "organizers" }
        },
        String
      )
    ).toBe("After each rehearsal · no due date · each organizer");
  });

  it("creates one that fires as a rehearsal ends", async () => {
    renderApp("/tasks/triggered");
    const button = await screen.findByRole("button", { name: "New triggered task" });
    await waitFor(() => expect(button).toBeEnabled());
    fireEvent.click(button);
    const dialog = within(await screen.findByRole("dialog", { name: "New triggered task" }));
    set(dialog, "Title", "Send out rehearsal notes");
    set(dialog, "Trigger", "after_rehearsal");
    expect(dialog.getByLabelText("How long after")).toHaveValue(0);
    fireEvent.click(dialog.getByRole("button", { name: "Create Task" }));

    await waitFor(() =>
      expect(apiMock.createTaskTrigger).toHaveBeenCalledWith(
        expect.objectContaining({
          body: expect.objectContaining({
            when: { type: "after_rehearsal", offset: { amount: 0, unit: "hours" } }
          })
        })
      )
    );
  });
});

describe("one person's own task", () => {
  beforeEach(resetMocks);

  const task = {
    taskId: "task-1",
    eventId: "event-1",
    assigneeIds: ["user-1"],
    eligibleRoles: ["organizer"],
    assignmentMode: "assigned",
    reminderPolicy: "default",
    status: "open",
    visibility: "eligible_and_organizers",
    createdAt: "2026-01-01T00:00:00.000Z",
    createdBy: "system",
    updatedAt: "2026-01-01T00:00:00.000Z"
  } as const;

  it.each([
    ["offers no assignee", { trigger: { oneEach: true } }, false],
    ["offers an assignee for any other", { trigger: {} }, true]
  ])("%s", async (_name, extra, offered) => {
    apiMock.listEventTasks.mockImplementation((async ({ eventId }: { eventId: string }) => ({
      ok: true,
      tasks: eventId === "general" ? [{ ...task, ...extra, title: "Share notes" }] : []
    })) as never);
    renderApp("/tasks");
    fireEvent.click(await screen.findByRole("button", { name: "Edit" }));
    const dialog = within(await screen.findByRole("dialog", { name: "Edit task" }));

    expect(Boolean(dialog.queryByLabelText("Assignee"))).toBe(offered);
  });
});

describe("deactivating someone", () => {
  beforeEach(resetMocks);

  const pat = {
    userId: "presenter-1",
    displayName: "Pat Presenter",
    email: "pat@example.org",
    status: "active",
    createdAt: "2026-01-01T00:00:00.000Z",
    createdBy: "system",
    updatedAt: "2026-01-01T00:00:00.000Z"
  };

  async function ask(taskCount: number) {
    await signInAs([grant("admin")]);
    apiMock.getUser.mockResolvedValue({ ok: true, user: pat, grants: [], history: [] } as never);
    apiMock.getUserHandover.mockResolvedValue({ ok: true, taskCount });
    renderApp("/users/presenter-1");
    fireEvent.click(await screen.findByRole("button", { name: "Deactivate" }));
    return within(await screen.findByRole("dialog", { name: "Deactivate Pat Presenter?" }));
  }

  const deactivatedWith = (handoverTo: string | undefined) =>
    waitFor(() =>
      expect(apiMock.deactivateUser).toHaveBeenCalledWith(
        expect.objectContaining({ userId: "presenter-1", handoverTo })
      )
    );

  it("asks what to do with their open tasks, starting with taking them over", async () => {
    const dialog = await ask(2);
    expect(dialog.getByLabelText("Hand over 2 open tasks to")).toHaveValue("user-1");
    set(dialog, "Hand over 2 open tasks to", "claimable");
    fireEvent.click(dialog.getByRole("button", { name: "Deactivate User" }));

    await deactivatedWith("claimable");
  });

  it("asks nothing when there is nothing to hand over", async () => {
    const dialog = await ask(0);
    expect(dialog.queryByRole("combobox")).not.toBeInTheDocument();
    fireEvent.click(dialog.getByRole("button", { name: "Deactivate User" }));

    await deactivatedWith(undefined);
  });
});
