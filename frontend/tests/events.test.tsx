import "./support/mocks";
import { cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import apiMock from "./support/apiMock";
import { resizeImage } from "../src/lib/images";
import { grant, heading, renderApp, resetMocks, signInAs } from "./support/render";

const type = (scope: ReturnType<typeof within>, label: string | RegExp, value: string) =>
  fireEvent.change(scope.getByLabelText(label), { target: { value } });

const dialog = async (name: string | RegExp) => within(await screen.findByRole("dialog", { name }));

const tabHeadings = {
  "/presenters": "Lineup",
  "/sessions": "Sessions",
  "/program": "Event program",
  "/marketing": "Posters"
};

async function openTab(tab: keyof typeof tabHeadings) {
  renderApp(`/events/event-1${tab}`);
  // Each tab is downloaded on first use, after the event itself has loaded.
  await heading(tabHeadings[tab]);
}

async function rosterMenu(presenter: string, item: string | RegExp) {
  const button = await screen.findByRole("button", { name: `Actions for ${presenter}` });
  fireEvent.click(button);
  fireEvent.click(await screen.findByRole("menuitem", { name: item }));
}

// jsdom cannot draw, so resizing is stood in for.
vi.mock("../src/lib/images", () => ({ posterSizes: {}, resizeImage: vi.fn() }));

describe("event management", () => {
  beforeEach(async () => {
    resetMocks();
    await signInAs([grant("organizer")]);
  });

  it("creates an event with a picked date", async () => {
    renderApp("/events");
    fireEvent.click(await screen.findByRole("button", { name: "New event" }));
    const form = await dialog("New event");
    type(form, "Slug", "v43");
    type(form, "Date", "2026-10-01");
    await form.findByRole("option", { name: "Eulogy" });
    type(form, "Venue", "Eulogy");
    fireEvent.click(form.getByRole("button", { name: "Create Event" }));

    await waitFor(() =>
      expect(apiMock.createEvent).toHaveBeenCalledWith(
        expect.objectContaining({
          body: expect.objectContaining({
            slug: "v43",
            venueName: "Eulogy",
            date: "2026-10-01T12:00:00.000Z"
          })
        })
      )
    );
  });

  it("fills the slug and name from the volume number", async () => {
    renderApp("/events");
    fireEvent.click(await screen.findByRole("button", { name: "New event" }));
    const form = await dialog("New event");
    type(form, "Volume number", "3");

    expect(form.getByLabelText("Slug")).toHaveValue("v03");
    expect(form.getByLabelText("Name")).toHaveValue("PechaKucha Night Asheville vol 3");
    expect(form.queryByRole("checkbox")).not.toBeInTheDocument();

    type(form, "Slug", "special");
    type(form, "Volume number", "4");
    expect(form.getByLabelText("Slug")).toHaveValue("special");
    expect(form.getByLabelText("Name")).toHaveValue("PechaKucha Night Asheville vol 4");
  });

  it("shows past events unless asked not to, and sorts by a column", async () => {
    const { events } = await apiMock.listEvents();
    apiMock.listEvents.mockResolvedValue({
      ok: true,
      events: [
        ...events,
        { ...events[0]!, eventId: "event-2", name: "Alpha Night", date: "2099-01-01T12:00:00.000Z" }
      ]
    });
    renderApp("/events");
    await screen.findAllByRole("link", { name: "PechaKucha Night Vol. 42" });
    const names = () =>
      screen
        .getAllByRole("row")
        .slice(1)
        .map((row) => row.querySelector("td")!.textContent);

    const hide = screen.getByRole("checkbox", { name: "Hide past events" });
    expect(hide).not.toBeChecked();
    fireEvent.click(hide);
    expect(names()).toEqual(["Alpha Night"]);
    await waitFor(() =>
      expect(apiMock.patchMe).toHaveBeenCalledWith(
        expect.objectContaining({ body: { appearance: { hidePastEvents: true } } })
      )
    );
    // Shown again, for what follows.
    await waitFor(() => expect(hide).toBeEnabled());
    fireEvent.click(hide);
    await waitFor(() => expect(hide).toBeEnabled());
    expect(names()).toEqual(["Alpha Night", "PechaKucha Night Vol. 42"]);

    fireEvent.click(screen.getByRole("button", { name: "Name" }));
    fireEvent.click(screen.getByRole("button", { name: "Name" }));
    expect(screen.getByRole("columnheader", { name: /Name/ })).toHaveAttribute(
      "aria-sort",
      "descending"
    );
    expect(names()).toEqual(["PechaKucha Night Vol. 42", "Alpha Night"]);
  });

  it("explains what a slug is", async () => {
    renderApp("/events");
    fireEvent.focus(await screen.findByRole("button", { name: "What is a slug?" }));
    expect(screen.getByText(/web address of the event's page/)).toBeInTheDocument();
  });

  it("adds a venue from the new event dialog", async () => {
    renderApp("/events");
    fireEvent.click(await screen.findByRole("button", { name: "New event" }));
    const form = await dialog("New event");
    type(form, "Venue", "__add__");
    const venue = await dialog("New venue");
    type(venue, "Venue name", "The Mule");
    fireEvent.click(venue.getByRole("button", { name: "Save Venue" }));

    await waitFor(() => expect(form.getByLabelText("Venue")).toHaveValue("The Mule"));
    expect(apiMock.createEvent).not.toHaveBeenCalled();
  });

  it("suggests a returning presenter", async () => {
    apiMock.createPresenter.mockResolvedValue({
      ok: true,
      presenter: { pipelineStatus: "prospective" },
      user: { displayName: "Robin Returning" }
    } as any);
    await openTab("/presenters");
    fireEvent.click(screen.getByRole("button", { name: "Add presenter" }));
    const form = await dialog("Add presenter");
    type(form, "Name", "rob");
    fireEvent.click(await form.findByRole("button", { name: /Robin Returning/ }));
    expect(form.getByLabelText("Phone number")).toHaveValue("+18285550123");
    fireEvent.click(form.getByRole("button", { name: "Attach Presenter" }));

    await waitFor(() =>
      expect(apiMock.createPresenter).toHaveBeenCalledWith(
        expect.objectContaining({ body: expect.objectContaining({ userId: "user-7" }) })
      )
    );
  });

  it("describes the poster already on the website", async () => {
    const response = await apiMock.getEventDashboard();
    apiMock.getEventDashboard.mockResolvedValue({
      ...response,
      dashboard: {
        ...response.dashboard,
        event: { ...response.dashboard.event, posterImageUrl: "https://example.org/p.png" } as any
      }
    });
    apiMock.patchEvent.mockResolvedValue({ ok: true, event: {} } as any);
    await openTab("/marketing");
    const slot = within(screen.getByRole("region", { name: "Landscape poster" }));
    type(slot, "Description", "No text");
    fireEvent.click(screen.getByRole("button", { name: "Save Descriptions" }));

    await waitFor(() =>
      expect(apiMock.patchEvent).toHaveBeenCalledWith(
        expect.objectContaining({
          body: {
            posters: [expect.objectContaining({ description: "No text", slot: "landscape" })]
          }
        })
      )
    );
  });

  it("uploads smaller copies of a poster, and asks before deleting it", async () => {
    vi.mocked(resizeImage).mockImplementation(async (_file, _side, suffix) => {
      return new File(["small"], `art-${suffix}.jpg`, { type: "image/jpeg" });
    });
    // As the API does: what is saved is what is read back.
    const loaded = await apiMock.getEventDashboard();
    apiMock.patchEvent.mockImplementation((async ({ body }: any) => {
      apiMock.getEventDashboard.mockResolvedValue({
        ...loaded,
        dashboard: {
          ...loaded.dashboard,
          event: { ...loaded.dashboard.event, posters: body.posters }
        }
      } as any);
      return { ok: true, event: { posters: body.posters } };
    }) as any);
    await openTab("/marketing");
    fireEvent.change(screen.getByLabelText("Upload landscape poster"), {
      target: { files: [new File(["art"], "art.png", { type: "image/png" })] }
    });

    expect(await screen.findByText("1 poster(s) added")).toBeInTheDocument();
    expect(apiMock.createPresenterAssetUpload).toHaveBeenCalledTimes(3);
    const [{ body }] = apiMock.patchEvent.mock.calls[0] as any;
    expect(body.posters[0]).toHaveProperty("thumbnailUrl");
    expect(body.posters[0]).toHaveProperty("webUrl");

    fireEvent.click(screen.getByRole("button", { name: "Remove" }));
    const confirm = await dialog("Remove poster");
    fireEvent.click(confirm.getByRole("button", { name: "Delete Poster" }));
    await waitFor(() =>
      expect(apiMock.patchEvent).toHaveBeenLastCalledWith(
        expect.objectContaining({ body: { posters: [] } })
      )
    );
  });

  it("edits an event's details", async () => {
    renderApp("/events/event-1");
    fireEvent.click(await screen.findByRole("button", { name: "Edit event" }));
    const form = within(await screen.findByRole("form", { name: "Event details" }));
    await form.findByRole("option", { name: "Eulogy" });
    type(form, "Venue", "Eulogy");
    type(form, "Volume number", "");
    type(form, "Collaborators", "The Collider, AIGA Asheville, ");
    fireEvent.click(form.getByRole("button", { name: "Save changes" }));

    expect(await screen.findByText("Event saved")).toBeInTheDocument();
    const { body } = (apiMock.patchEvent.mock.calls[0] as any)[0];
    expect(body).toMatchObject({ venueName: "Eulogy", volumeNumber: null, isVolume: false });
    expect(body.collaborators).toEqual(["The Collider", "AIGA Asheville"]);
    expect(body.date).toBeUndefined();
  });

  it("lists contacts with their presentations", async () => {
    renderApp("/contacts");
    expect(await screen.findByText("Presented at Vol. 41")).toBeInTheDocument();
  });

  it("asks before confirming, and does nothing if cancelled", async () => {
    await openTab("/presenters");
    fireEvent.click(screen.getByRole("button", { name: "Add presenter" }));
    const form = await dialog("Add presenter");
    type(form, "Name", "Sam Speaker");
    type(form, "Status", "confirmed");
    fireEvent.click(form.getByRole("button", { name: "Attach Presenter" }));
    const confirm = await dialog("Confirm Sam Speaker?");
    expect(confirm.getByText(/has no email address yet/)).toBeInTheDocument();
    fireEvent.click(confirm.getByRole("button", { name: "Cancel" }));
    expect(apiMock.createPresenter).not.toHaveBeenCalled();

    type(form, "Email", "sam@example.org");
    fireEvent.click(form.getByRole("button", { name: "Attach Presenter" }));
    const again = await dialog("Confirm Sam Speaker?");
    expect(again.getByText(/can be emailed an invitation/)).toBeInTheDocument();
    fireEvent.click(again.getByRole("button", { name: "Confirm Without Sending" }));
    await waitFor(() => expect(apiMock.createPresenter).toHaveBeenCalledTimes(1));
    expect(apiMock.createPresenter.mock.calls[0]).toEqual([
      expect.objectContaining({ body: expect.objectContaining({ sendInvitation: false }) })
    ]);
  });

  it("separates presenter tasks from organizer tasks", async () => {
    const response = await apiMock.getEventDashboard();
    const task = response.dashboard.tasks[0]!;
    apiMock.getEventDashboard.mockResolvedValue({
      ...response,
      dashboard: {
        ...response.dashboard,
        tasks: [
          task,
          { ...task, taskId: "task-2", title: "Submit your bio", subjectUserId: "presenter-1" }
        ] as any
      }
    });
    renderApp("/events/event-1/tasks");
    await screen.findByText("Submit your bio");
    const show = screen.getByLabelText("Show");

    fireEvent.change(show, { target: { value: "organizer" } });
    expect(screen.queryByText("Submit your bio")).not.toBeInTheDocument();
    expect(screen.getByText("Set rehearsal dates")).toBeInTheDocument();

    fireEvent.change(show, { target: { value: "presenter" } });
    expect(screen.queryByText("Set rehearsal dates")).not.toBeInTheDocument();
    expect(screen.getByText("Submit your bio")).toBeInTheDocument();
  });

  it("counts the roster by status on the overview, confirmed first", async () => {
    renderApp("/events/event-1");
    const panel = (await heading("Presenters")).closest("section")!;

    expect([...panel.querySelectorAll("dt")].map((term) => term.textContent)).toEqual([
      "Confirmed",
      "Invited",
      "Prospective"
    ]);
    expect([...panel.querySelectorAll("dd")].map((value) => value.textContent)).toEqual([
      "2",
      "0",
      "0"
    ]);
  });

  it("summarizes each rehearsal on the overview", async () => {
    renderApp("/events/event-1");
    const panel = within(
      (await screen.findByRole("heading", { name: "Rehearsal 1" })).closest("section")!
    );
    expect(panel.getByText("Pat Presenter: Vegetarian")).toBeInTheDocument();
    expect(screen.queryByText("Task totals")).not.toBeInTheDocument();
  });

  it("opens an event from the list and switches sections", async () => {
    renderApp("/events");
    // Catalyst puts the row's link in every cell; only the first is in the tab order.
    const links = await screen.findAllByRole("link", { name: "PechaKucha Night Vol. 42" });
    fireEvent.click(links[0]!);
    await heading("Next tasks");
    expect(screen.getByText("Set rehearsal dates")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("link", { name: "Event program" }));
    expect(await heading("Event program")).toBeInTheDocument();
  });

  it("counts each presenter's own tasks in their roster row", async () => {
    const response = await apiMock.getEventDashboard();
    const task = {
      ...response.dashboard.tasks[0]!,
      title: "Submit your bio",
      subjectUserId: "presenter-1"
    };
    apiMock.getEventDashboard.mockResolvedValue({
      ...response,
      dashboard: { ...response.dashboard, tasks: [task] }
    });
    await openTab("/presenters");
    const row = (id: string) => within(screen.getByTestId(`roster-row-${id}`));

    expect(row("presenter-1").getByText("0/1")).toBeInTheDocument();
    expect(row("presenter-2").queryByText("0/1")).not.toBeInTheDocument();
  });

  it("attaches a presenter", async () => {
    apiMock.createPresenter.mockResolvedValue({
      ok: true,
      presenter: { pipelineStatus: "prospective" },
      user: { displayName: "New Person" }
    } as any);
    await openTab("/presenters");
    fireEvent.click(screen.getByRole("button", { name: "Add presenter" }));
    const form = await dialog("Add presenter");
    type(form, "Name", "New Person");
    type(form, "Email", "new@example.org");
    fireEvent.click(form.getByRole("button", { name: "Attach Presenter" }));

    expect(await screen.findByText("Presenter attached: New Person")).toBeInTheDocument();
    expect(apiMock.createPresenter).toHaveBeenCalledWith(
      expect.objectContaining({
        eventId: "event-1",
        body: expect.objectContaining({ email: "new@example.org" })
      })
    );
  });

  it("advances a presenter's pipeline status", async () => {
    await openTab("/presenters");
    fireEvent.change(await screen.findByLabelText("Status of Pat Presenter"), {
      target: { value: "invited" }
    });

    await waitFor(() =>
      expect(apiMock.patchPresenter).toHaveBeenCalledWith(
        expect.objectContaining({ userId: "presenter-1", body: { pipelineStatus: "invited" } })
      )
    );
  });

  it("lists those still being asked apart from the lineup, without anyone removed", async () => {
    const response = await apiMock.getEventDashboard();
    const [first, second] = response.dashboard.presenters;
    apiMock.getEventDashboard.mockResolvedValue({
      ...response,
      dashboard: {
        ...response.dashboard,
        presenters: [
          { ...first!, pipelineStatus: "invited" },
          { ...second!, pipelineStatus: "declined" }
        ] as any
      }
    });
    await openTab("/presenters");
    const potential = within(
      screen.getByRole("heading", { name: "Potential presenters" }).closest("section")!
    );

    expect(
      within(potential.getByTestId("roster-row-presenter-1")).getByRole("button", {
        name: "Alex Organizer"
      })
    ).toBeInTheDocument();
    expect(screen.queryByTestId("roster-row-presenter-2")).not.toBeInTheDocument();
    expect(screen.getByText("Nobody is confirmed yet.")).toBeInTheDocument();
  });

  it("has no potential presenters once the night is over, even unlocked", async () => {
    const response = await apiMock.getEventDashboard();
    apiMock.getEventDashboard.mockResolvedValue({
      ...response,
      dashboard: {
        ...response.dashboard,
        event: { ...response.dashboard.event, status: "completed" }
      }
    });
    await openTab("/presenters");
    fireEvent.click(await screen.findByRole("button", { name: "Unlock to edit" }));

    expect(screen.getByRole("heading", { name: "Lineup" })).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Potential presenters" })).not.toBeInTheDocument();
  });

  it("names an organizer's picture when it is tapped", async () => {
    await openTab("/presenters");
    const row = within(screen.getByTestId("roster-row-presenter-1"));
    const picture = row.getByRole("button", { name: "Alex Organizer" });
    expect(screen.queryByRole("tooltip")).not.toBeInTheDocument();

    fireEvent.click(picture);
    expect(screen.getByRole("tooltip")).toHaveTextContent("Alex Organizer");

    fireEvent.pointerDown(document.body);
    expect(screen.queryByRole("tooltip")).not.toBeInTheDocument();
  });

  it("removes a presenter once confirmed", async () => {
    await openTab("/presenters");
    await rosterMenu("Pat Presenter", "Remove from event");
    const confirm = await dialog("Remove from event");
    expect(apiMock.removePresenter).not.toHaveBeenCalled();
    fireEvent.click(confirm.getByRole("button", { name: "Remove Presenter" }));

    await waitFor(() =>
      expect(apiMock.removePresenter).toHaveBeenCalledWith(
        expect.objectContaining({ eventId: "event-1", userId: "presenter-1" })
      )
    );
  });

  it("reorders presenters by drag and drop", async () => {
    await openTab("/presenters");
    const first = screen.getByTestId("roster-row-presenter-1");
    fireEvent.dragStart(screen.getByTestId("roster-row-presenter-2"));
    fireEvent.dragOver(first);
    fireEvent.drop(first);

    await waitFor(() =>
      expect(apiMock.reorderPresenters).toHaveBeenCalledWith(
        expect.objectContaining({ eventId: "event-1", userIds: ["presenter-2", "presenter-1"] })
      )
    );
  });

  it("reorders presenters without a mouse", async () => {
    await openTab("/presenters");
    fireEvent.click(screen.getByRole("button", { name: "Move Pat Presenter down" }));

    await waitFor(() =>
      expect(apiMock.reorderPresenters).toHaveBeenCalledWith(
        expect.objectContaining({ userIds: ["presenter-2", "presenter-1"] })
      )
    );
  });

  it("lists and moves co-presenters as one presentation", async () => {
    const response = await apiMock.getEventDashboard();
    const [pat, other] = response.dashboard.presenters;
    apiMock.getEventDashboard.mockResolvedValue({
      ...response,
      dashboard: {
        ...response.dashboard,
        presenters: [
          { ...pat!, presentationId: "talk-1" },
          { ...other!, presentationId: "talk-1", orderIndex: "003" },
          { ...other!, userId: "presenter-3", orderIndex: "002" }
        ] as any
      }
    });
    await openTab("/presenters");

    // Together, under one place in the running order.
    const rows = screen.getAllByTestId(/roster-row-/).map((row) => row.dataset.testid);
    expect(rows).toEqual([
      "roster-row-presenter-1",
      "roster-row-presenter-2",
      "roster-row-presenter-3"
    ]);
    fireEvent.click(screen.getByRole("button", { name: /^Move Pat Presenter and .* down$/ }));

    await waitFor(() =>
      expect(apiMock.reorderPresenters).toHaveBeenCalledWith(
        expect.objectContaining({ userIds: ["presenter-3", "presenter-1", "presenter-2"] })
      )
    );
  });

  it("edits presenter program details", async () => {
    await openTab("/presenters");
    await rosterMenu("Pat Presenter", "Details");
    const form = await dialog(/Presenter details/);
    type(form, "Program Display Name", "Pat P.");
    type(form, "Emcee Notes", "Pronounces it PAY-cha");
    fireEvent.click(form.getByRole("button", { name: "Save Details" }));

    await waitFor(() =>
      expect(apiMock.patchPresenter).toHaveBeenCalledWith(
        expect.objectContaining({
          userId: "presenter-1",
          body: expect.objectContaining({
            programDisplayName: "Pat P.",
            emceeNotes: "Pronounces it PAY-cha",
            hiddenFromProgram: false
          })
        })
      )
    );
  });

  it("opens details from a presenter's name, to add and remove organizer contacts", async () => {
    await openTab("/presenters");
    expect(screen.getByRole("link", { name: "Pat Presenter" })).toHaveAttribute(
      "href",
      "/users/presenter-1"
    );
    fireEvent.click(screen.getByRole("button", { name: "Add event bio for Pat Presenter" }));
    const form = await dialog(/Presenter details/);
    fireEvent.click(form.getByRole("button", { name: "Remove Alex Organizer" }));
    fireEvent.click(form.getByRole("button", { name: "Add organizer contact" }));
    fireEvent.click(await screen.findByRole("menuitem", { name: "Alex Organizer" }));
    fireEvent.click(form.getByRole("button", { name: "Remove Alex Organizer" }));
    fireEvent.click(form.getByRole("checkbox", { name: "Hide from public program" }));
    fireEvent.click(form.getByRole("button", { name: "Save Details" }));

    await waitFor(() =>
      expect(apiMock.patchPresenter).toHaveBeenCalledWith(
        expect.objectContaining({
          body: expect.objectContaining({ organizerIds: [], hiddenFromProgram: true })
        })
      )
    );
  });

  it("ticks off what each presenter has sent in", async () => {
    await openTab("/presenters");
    const row = within(screen.getByTestId("roster-row-presenter-1"));

    for (const name of [/^Add event photo/, /^Add event bio/]) {
      const add = row.getByRole("button", { name });
      expect(add.querySelector('[data-icon="plus"]')).toBeInTheDocument();
    }
    expect(row.getByText("Video details missing")).toBeInTheDocument();
  });

  it("provisions a PowerPoint template", async () => {
    await openTab("/presenters");
    await rosterMenu("Pat Presenter", "Presentation");
    fireEvent.click(await screen.findByRole("button", { name: /PPT Template/ }));

    expect(await screen.findByText(/template created and presenter notified/i)).toBeInTheDocument();
    expect(apiMock.provisionPresenterTemplate).toHaveBeenCalledWith(
      expect.objectContaining({ eventId: "event-1", userId: "presenter-1" })
    );
  });

  it("creates a session with an RSVP due date", async () => {
    await openTab("/sessions");
    fireEvent.click(screen.getByRole("button", { name: "Add session" }));
    const form = await dialog("Add session");
    type(form, "Date", "2026-08-20");
    const times = within(form.getByLabelText("Start time")).getAllByRole("option");
    // A blank choice and every quarter hour.
    expect(times).toHaveLength(97);
    type(form, "Start time", "18:00");
    type(form, "RSVP due date (optional)", "2026-08-15");
    fireEvent.click(form.getByRole("button", { name: "Create Session" }));

    await waitFor(() =>
      expect(apiMock.createSession).toHaveBeenCalledWith(
        expect.objectContaining({
          body: expect.objectContaining({
            date: new Date("2026-08-20T18:00").toISOString(),
            presenterRsvpDeadline: "2026-08-15T12:00:00.000Z"
          })
        })
      )
    );
  });

  it("rejects an RSVP due date after the session date", async () => {
    await openTab("/sessions");
    fireEvent.click(screen.getByRole("button", { name: "Add session" }));
    const form = await dialog("Add session");
    type(form, "Date", "2026-08-20");
    type(form, "RSVP due date (optional)", "2026-08-21");
    fireEvent.click(form.getByRole("button", { name: "Create Session" }));

    expect(form.getByText("RSVP due date can't be after the session date.")).toBeInTheDocument();
    expect(apiMock.createSession).not.toHaveBeenCalled();

    type(form, "RSVP due date (optional)", "2026-08-20");
    fireEvent.click(form.getByRole("button", { name: "Create Session" }));
    await waitFor(() => expect(apiMock.createSession).toHaveBeenCalled());
  });

  it("saves a session without a start time as a date alone", async () => {
    await openTab("/sessions");
    fireEvent.click(screen.getByRole("button", { name: "Add session" }));
    const form = await dialog("Add session");
    type(form, "Date", "2026-08-20");
    fireEvent.click(form.getByRole("button", { name: "Create Session" }));

    await waitFor(() =>
      expect(apiMock.createSession).toHaveBeenCalledWith(
        expect.objectContaining({
          body: expect.objectContaining({ date: "2026-08-20T12:00:00.000Z", startTime: "" })
        })
      )
    );
  });

  it("deletes a session once confirmed", async () => {
    await openTab("/sessions");
    fireEvent.click(screen.getByRole("button", { name: "Delete" }));
    const confirm = await dialog("Delete session");
    expect(apiMock.deleteSession).not.toHaveBeenCalled();
    fireEvent.click(confirm.getByRole("button", { name: "Delete Session" }));

    await waitFor(() =>
      expect(apiMock.deleteSession).toHaveBeenCalledWith(
        expect.objectContaining({ eventId: "event-1", sessionId: "session-1" })
      )
    );
  });

  it("lets an organizer answer their own RSVP from the logistics table", async () => {
    await openTab("/sessions");
    fireEvent.change(screen.getByLabelText(/^Rehearsal 1 RSVP for Alex/), {
      target: { value: "maybe" }
    });

    await waitFor(() =>
      expect(apiMock.putMyRsvp).toHaveBeenCalledWith(
        expect.objectContaining({
          eventId: "event-1",
          body: { rsvpBySession: { "session-1": "maybe" }, rsvpNotesBySession: {} }
        })
      )
    );
  });

  it("edits a session without moving its date", async () => {
    await openTab("/sessions");
    fireEvent.click(screen.getByRole("button", { name: "Edit" }));
    const form = await dialog("Edit session");
    fireEvent.click(form.getByRole("button", { name: "Update Session" }));

    await waitFor(() =>
      expect(apiMock.patchSession).toHaveBeenCalledWith(
        expect.objectContaining({
          sessionId: "session-1",
          body: expect.objectContaining({
            date: "2026-08-20T18:00:00.000Z",
            presenterRsvpDeadline: "2026-08-15T12:00:00.000Z"
          })
        })
      )
    );
  });

  it("records a presenter's RSVP and queues rehearsal summaries", async () => {
    await openTab("/sessions");
    fireEvent.change(screen.getByLabelText("Rehearsal 1 RSVP for Pat Presenter"), {
      target: { value: "no" }
    });
    await waitFor(() =>
      expect(apiMock.patchPresenter).toHaveBeenCalledWith(
        expect.objectContaining({
          userId: "presenter-1",
          body: { rsvpBySession: { "session-1": "no" } }
        })
      )
    );

    expect(await screen.findByText(/Pat Presenter: Vegan/)).toBeInTheDocument();
    fireEvent.click(await screen.findByRole("button", { name: "Queue This Summary to Slack" }));

    await waitFor(() =>
      expect(apiMock.queueRehearsalSummaries).toHaveBeenCalledWith(
        expect.objectContaining({ eventId: "event-1", sessionIds: ["session-1"] })
      )
    );
  });

  /** Types into the formatted text box, as pasting does. */
  const describeAs = (text: string) =>
    fireEvent.paste(screen.getByRole("textbox", { name: "Public Description" }), {
      clipboardData: { types: ["text/plain"], getData: () => text }
    });

  it("saves and publishes in one go while there are unsaved edits", async () => {
    await openTab("/program");
    await screen.findByRole("textbox", { name: "Public Description" });
    expect(screen.getByRole("button", { name: "Publish Program" })).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /View public program/ })).not.toBeInTheDocument();
    describeAs("**Nine** speakers, one night");
    fireEvent.click(await screen.findByRole("button", { name: "Save and Publish" }));

    await waitFor(() =>
      expect(apiMock.patchEvent).toHaveBeenCalledWith(
        expect.objectContaining({
          body: {
            publicDescription: "<p><strong>Nine</strong> speakers, one night</p>",
            programPublished: true
          }
        })
      )
    );
    expect(apiMock.patchEvent).toHaveBeenCalledTimes(1);
  });

  it("keeps the typing when saving and publishing fails", async () => {
    apiMock.patchEvent.mockRejectedValueOnce(new Error("Not saved"));
    await openTab("/program");
    await screen.findByRole("textbox", { name: "Public Description" });
    describeAs("Nine speakers");
    fireEvent.click(await screen.findByRole("button", { name: "Save and Publish" }));

    expect(await screen.findByText("Not saved")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Save and Publish" })).toBeInTheDocument();
    expect(apiMock.patchEvent).toHaveBeenCalledTimes(1);
  });

  it("unpublishes without saving what has been typed, and links to a published program", async () => {
    const loaded = await apiMock.getEventDashboard();
    apiMock.getEventDashboard.mockResolvedValue({
      ...loaded,
      dashboard: {
        ...loaded.dashboard,
        event: { ...loaded.dashboard.event, programPublishedAt: "2026-08-01T00:00:00.000Z" }
      }
    } as never);
    await openTab("/program");
    await screen.findByRole("textbox", { name: "Public Description" });
    expect(screen.getByRole("link", { name: /View public program/ })).toHaveAttribute(
      "href",
      "https://www.example.org/events/v42"
    );
    expect(screen.getByText(/Saving updates the public page/)).toBeInTheDocument();
    describeAs("Nine speakers");
    await screen.findByRole("button", { name: "Discard changes" });
    fireEvent.click(screen.getByRole("button", { name: "Unpublish Program" }));

    await waitFor(() =>
      expect(apiMock.patchEvent).toHaveBeenCalledWith(
        expect.objectContaining({ body: { programPublished: false } })
      )
    );
    expect(screen.getByRole("textbox", { name: "Public Description" })).toHaveTextContent(
      "Nine speakers"
    );
    expect(screen.getByRole("button", { name: "Save and Update Public Page" })).toBeEnabled();
  });

  it("drops a dialog's draft on Cancel, and keeps it on Escape", async () => {
    renderApp("/events");
    const open = async () => {
      fireEvent.click(await screen.findByRole("button", { name: "New event" }));
      return dialog("New event");
    };
    const closed = () =>
      waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());

    let form = await open();
    expect(form.queryByRole("button", { name: "Discard draft" })).not.toBeInTheDocument();
    type(form, "Slug", "kept");
    expect(form.queryByText(/Restored/)).not.toBeInTheDocument();
    fireEvent.keyDown(form.getByLabelText("Slug"), { key: "Escape" });
    await closed();

    form = await open();
    expect(form.getByLabelText("Slug")).toHaveValue("kept");
    expect(form.getByText(/Restored what you typed before/)).toBeInTheDocument();
    fireEvent.click(form.getByRole("button", { name: "Cancel" }));
    await closed();

    form = await open();
    expect(form.getByLabelText("Slug")).toHaveValue("");
  });

  it("shows a load failure with a way to retry", async () => {
    apiMock.getEventDashboard.mockRejectedValueOnce(new Error("Dashboard unavailable"));
    renderApp("/events/event-1");

    expect(await screen.findByRole("alert")).toHaveTextContent("Dashboard unavailable");
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(await heading("PechaKucha Night Vol. 42")).toBeInTheDocument();
  });
});

describe("a presenter's event profile", () => {
  beforeEach(async () => {
    resetMocks();
    await signInAs([grant("organizer")]);
  });

  it("changes their bio and photo for that event", async () => {
    apiMock.getUser.mockResolvedValue({
      ok: true,
      user: { userId: "presenter-1", displayName: "Pat Presenter" },
      grants: [],
      history: [],
      photos: ["https://uploads.example.org/then.jpg"]
    } as never);
    await openTab("/presenters");
    fireEvent.click(screen.getByRole("button", { name: "Add event photo for Pat Presenter" }));
    const form = await dialog(/Presenter details/);
    fireEvent.click(await form.findByRole("button", { name: "Use earlier photo 1" }));
    fireEvent.paste(form.getByRole("textbox", { name: /Bio for this event/ }), {
      clipboardData: { types: ["text/plain"], getData: () => "Draws maps." }
    });
    fireEvent.click(form.getByRole("button", { name: "Save Details" }));

    await waitFor(() =>
      expect(apiMock.patchPresenter).toHaveBeenCalledWith(
        expect.objectContaining({
          body: expect.objectContaining({
            bio: "<p>Draws maps.</p>",
            headshotUrl: "https://uploads.example.org/then.jpg"
          })
        })
      )
    );
  });
});

describe("a presenter nobody was assigned to", () => {
  beforeEach(async () => {
    resetMocks();
    await signInAs([grant("organizer")]);
  });

  it.each([
    ["the importer", { createdBy: "import:squarespace" }],
    ["the app itself", { createdBy: "system" }],
    ["an organizer, since removed", { createdBy: "user-1", organizerIds: [] }]
  ])("shows a dash where they were added by %s", async (_who, record) => {
    const loaded = await apiMock.getEventDashboard();
    const [first, ...rest] = loaded.dashboard.presenters;
    apiMock.getEventDashboard.mockResolvedValue({
      ...loaded,
      dashboard: { ...loaded.dashboard, presenters: [{ ...first!, ...record }, ...rest] }
    } as never);
    await openTab("/presenters");
    const row = within(screen.getByTestId("roster-row-presenter-1"));

    expect(row.getByText("No organizers")).toBeInTheDocument();
    expect(row.queryByRole("button", { name: "Someone else" })).not.toBeInTheDocument();
    fireEvent.click(row.getByRole("button", { name: "Add event bio for Pat Presenter" }));
    const form = await dialog(/Presenter details/);
    const contacts = within(form.getByRole("group", { name: "Organizer contact(s)" }));
    expect(contacts.queryByRole("button", { name: /^Remove / })).not.toBeInTheDocument();
  });
});

describe("the roster's pictures and invitations", () => {
  beforeEach(async () => {
    resetMocks();
    await signInAs([grant("organizer")]);
  });

  async function roster(presenter: object, user: object) {
    const loaded = await apiMock.getEventDashboard();
    const [first, ...rest] = loaded.dashboard.presenters;
    apiMock.getEventDashboard.mockResolvedValue({
      ...loaded,
      dashboard: {
        ...loaded.dashboard,
        presenters: [{ ...first!, ...presenter }, ...rest]
      }
    } as never);
    apiMock.listUsers.mockResolvedValue({
      ok: true,
      users: [{ userId: "presenter-1", displayName: "Pat Presenter", ...user }],
      organizerIds: []
    } as never);
    await openTab("/presenters");
    return within(screen.getByTestId("roster-row-presenter-1"));
  }

  it("shows the start of a bio, and opens the event profile from it and from the photo", async () => {
    const row = await roster(
      { bio: "<p>Draws <em>maps</em>.</p><p>Often.</p>", headshotUrl: "https://example.org/e.jpg" },
      { status: "active", authSubject: "sub" }
    );
    const bio = row.getByRole("button", { name: "Event bio of Pat Presenter" });
    fireEvent.focus(bio);
    expect(screen.getByRole("tooltip")).toHaveTextContent("Draws maps. Often.");

    fireEvent.click(row.getByRole("button", { name: "Event photo of Pat Presenter" }));
    expect(await screen.findByRole("dialog", { name: /Presenter details/ })).toBeInTheDocument();
  });

  it("shows the profile photo where none was chosen for the event", async () => {
    const row = await roster(
      { headshotUrl: undefined },
      { status: "contact", photoUrl: "https://example.org/profile.jpg" }
    );
    const photo = row.getByRole("button", { name: "Default photo of Pat Presenter" });
    expect(photo.querySelector("img")).toHaveAttribute("src", "https://example.org/profile.jpg");
  });

  it("warns of a confirmed presenter not yet sent an invitation, and sends it", async () => {
    const row = await roster(
      { pipelineStatus: "confirmed" },
      { status: "contact", email: "pat@example.org" }
    );
    fireEvent.click(row.getByRole("button", { name: /not invited/ }));
    const asked = await dialog("Invite Pat Presenter?");
    expect(apiMock.invitePresenter).not.toHaveBeenCalled();
    fireEvent.click(asked.getByRole("button", { name: "Send Invitation" }));

    await waitFor(() => expect(apiMock.invitePresenter).toHaveBeenCalledTimes(1));
  });

  it("warns of a missing address, which can be saved without sending", async () => {
    const row = await roster({ pipelineStatus: "confirmed" }, { status: "contact" });
    fireEvent.click(row.getByRole("button", { name: /no email address to invite/ }));
    const asked = await dialog("Invite Pat Presenter?");
    fireEvent.change(asked.getByLabelText("Email"), { target: { value: "pat@example.org" } });
    fireEvent.click(asked.getByRole("button", { name: "Save Without Sending" }));

    await waitFor(() => expect(apiMock.changeUserEmail).toHaveBeenCalled());
    expect(apiMock.changeUserEmail.mock.calls[0]).toEqual([
      expect.objectContaining({ email: "pat@example.org", sendInvitation: false })
    ]);
    expect(apiMock.invitePresenter).not.toHaveBeenCalled();
  });

  it("offers to resend to someone invited who has not signed up", async () => {
    const row = await roster(
      { pipelineStatus: "confirmed" },
      { status: "active", email: "pat@example.org", invitedAt: "2026-01-01T12:00:00.000Z" }
    );
    fireEvent.click(row.getByRole("button", { name: /not signed up/ }));
    const asked = await dialog("Resend Pat Presenter's invitation?");
    fireEvent.click(asked.getByRole("button", { name: "Resend Invitation" }));
    await waitFor(() => expect(apiMock.invitePresenter).toHaveBeenCalledTimes(1));
  });

  it("opens the invitation from a task's link", async () => {
    await roster({ pipelineStatus: "confirmed" }, { status: "contact" });
    cleanup();
    renderApp("/events/event-1/presenters?invite=presenter-1");

    expect(
      await screen.findByRole("dialog", { name: "Invite Pat Presenter?" })
    ).toBeInTheDocument();
  });

  it("does not warn about someone who has signed up", async () => {
    const row = await roster(
      { pipelineStatus: "confirmed" },
      { status: "active", email: "pat@example.org", authSubject: "sub" }
    );
    expect(row.queryByRole("button", { name: /PK GO account/ })).not.toBeInTheDocument();
  });
});

describe("venue names", () => {
  beforeEach(async () => {
    resetMocks();
    await signInAs([grant("organizer")]);
  });

  it.each([
    ["their website", { websiteUrl: "https://eulogy.example.org", address: "10 Buxton Ave" }],
    ["a map, with only an address", { address: "10 Buxton Ave" }]
  ])("link to %s", async (_what, known) => {
    apiMock.listVenues.mockResolvedValue({
      ok: true,
      venues: [{ venueId: "venue-1", name: "Eulogy", ...known }]
    } as never);
    renderApp("/events/venues");

    expect(await screen.findByRole("link", { name: "Eulogy" })).toHaveAttribute(
      "href",
      "websiteUrl" in known
        ? "https://eulogy.example.org"
        : "https://www.google.com/maps/search/?api=1&query=Eulogy%2C%2010%20Buxton%20Ave"
    );
  });

  it("are plain text with neither", async () => {
    renderApp("/events/venues");

    expect(await screen.findByText("Eulogy")).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Eulogy" })).not.toBeInTheDocument();
  });
});
