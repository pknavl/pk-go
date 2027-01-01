import "./support/mocks";
import { fireEvent, screen } from "@testing-library/react";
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
    expect(screen.getByRole("button", { name: "Edit event" })).toBeDisabled();
    for (const status of screen.getAllByRole("combobox", { name: /^Status of/ })) {
      expect(status).toBeDisabled();
    }

    fireEvent.click(screen.getByRole("button", { name: "Unlock to edit" }));
    expect(add).toBeEnabled();

    fireEvent.click(screen.getByRole("button", { name: "Lock" }));
    expect(add).toBeDisabled();
  });
});
