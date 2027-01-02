import "./support/mocks";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";
import apiMock from "./support/apiMock";
import { grant, renderApp, resetMocks, signInAs } from "./support/render";

describe("a past event", () => {
  beforeEach(async () => {
    resetMocks();
    await signInAs([grant("organizer")]);
    const response = await apiMock.getEventDashboard();
    apiMock.getEventDashboard.mockResolvedValue({
      ...response,
      dashboard: {
        ...response.dashboard,
        event: { ...response.dashboard.event, date: "2020-03-01T12:00:00.000Z" }
      }
    } as never);
    renderApp("/events/event-1/presenters");
  });

  it("is locked until an organizer unlocks it, and can be locked again", async () => {
    const add = await screen.findByRole("button", { name: "Add presenter" });
    expect(add).toBeDisabled();
    // Unlocking stands in for editing.
    expect(screen.queryByRole("button", { name: "Edit event" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^Move / })).not.toBeInTheDocument();
    expect(screen.queryByText(/Drag rows/)).not.toBeInTheDocument();
    for (const status of screen.getAllByRole("combobox", { name: /^Status of/ })) {
      expect(status).toBeDisabled();
    }

    fireEvent.click(screen.getByRole("button", { name: "Unlock to edit" }));
    expect(add).toBeEnabled();

    fireEvent.click(screen.getByRole("button", { name: "Lock" }));
    expect(add).toBeDisabled();
  });

  it("stays unlocked, and keeps what was typed, from tab to tab", async () => {
    fireEvent.click(await screen.findByRole("button", { name: "Unlock to edit" }));
    fireEvent.click(screen.getByRole("link", { name: "Overview" }));

    fireEvent.change(await screen.findByLabelText("Name"), { target: { value: "Renamed" } });
    fireEvent.click(screen.getByRole("link", { name: "Presenters" }));
    expect(await screen.findByRole("button", { name: "Add presenter" })).toBeEnabled();

    fireEvent.click(screen.getByRole("link", { name: "event details" }));
    expect(await screen.findByLabelText("Name")).toHaveValue("Renamed");

    fireEvent.click(screen.getByRole("button", { name: "Lock" }));
    fireEvent.click(await screen.findByRole("button", { name: "Discard and lock" }));
    await waitFor(() => expect(screen.queryByLabelText("Name")).not.toBeInTheDocument());
  });

  it("keeps what was typed on the program tab too", async () => {
    fireEvent.click(await screen.findByRole("button", { name: "Unlock to edit" }));
    fireEvent.click(screen.getByRole("link", { name: "Event program" }));
    fireEvent.change(await screen.findByLabelText("Ticket URL"), {
      target: { value: "https://tickets.example.org" }
    });
    fireEvent.click(screen.getByRole("link", { name: "Presenters" }));
    fireEvent.click(await screen.findByRole("link", { name: "program" }));

    expect(await screen.findByLabelText("Ticket URL")).toHaveValue("https://tickets.example.org");
    fireEvent.click(screen.getByRole("button", { name: "Discard changes" }));
    expect(screen.getByLabelText("Ticket URL")).toHaveValue("");
  });

  it("shows a presenter's event profile read-only while locked, and offers to unlock", async () => {
    expect(await screen.findByRole("link", { name: "Pat Presenter" })).toHaveAttribute(
      "href",
      "/users/presenter-1"
    );
    fireEvent.click(screen.getByRole("button", { name: "Add event bio for Pat Presenter" }));

    const view = await screen.findByRole("dialog", { name: "Pat Presenter" });
    expect(within(view).getByText("This event is locked.")).toBeInTheDocument();
    expect(within(view).queryByRole("textbox")).not.toBeInTheDocument();
    fireEvent.click(within(view).getByRole("button", { name: "Unlock to edit" }));
    expect(await screen.findByRole("dialog", { name: /Presenter details/ })).toBeInTheDocument();
  });
});
