import { fireEvent, render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { App } from "../src/App";
import { formatTime, safeUrl } from "../src/lib/format";

const apiMocks = vi.hoisted(() => ({
  fetchSite: vi.fn(),
  fetchEvent: vi.fn(),
  getPublicApiUrl: vi.fn(() => "https://app-api.example.org"),
  getSubscribeUrl: vi.fn(() => "https://example.org/subscribe")
}));

vi.mock("../src/lib/api", async (importOriginal) => {
  const original = await importOriginal<typeof import("../src/lib/api")>();
  return { ...original, ...apiMocks };
});

const upcoming = {
  slug: "v42",
  name: "PechaKucha Night Vol. 42",
  isVolume: true,
  volumeNumber: 42,
  date: "2099-09-01T12:00:00.000Z",
  venueName: "The Grey Eagle",
  venueAddress: "185 Clingman Ave",
  eventStartTime: "19:30",
  publicDescription: "Nine speakers, one unforgettable night.",
  ticketUrl: "https://tickets.example.org/v42",
  status: "planned"
};

const past = {
  slug: "v41",
  name: "Volume 41",
  isVolume: true,
  volumeNumber: 41,
  date: "2026-05-22T12:00:00.000Z",
  venueName: "The Mule",
  ticketUrl: "https://tickets.example.org/v41",
  status: "completed"
};

const site = {
  upcomingEvents: [upcoming],
  pastEvents: [past],
  sponsors: [{ name: "Grey Eagle", tier: "venue", url: "https://thegreyeagle.com" }],
  organizers: [{ displayName: "Olive Organizer", bio: "<p>Runs the nights</p>" }]
};

const renderAt = (path: string) =>
  render(
    <MemoryRouter initialEntries={[path]}>
      <App />
    </MemoryRouter>
  );

const heading = (name: string | RegExp, level = 1) => screen.findByRole("heading", { name, level });

beforeEach(() => {
  apiMocks.fetchSite.mockResolvedValue(site);
  apiMocks.fetchEvent.mockImplementation(async (slug: string) => ({
    ...(slug === "v41" ? past : upcoming),
    presenters: [
      {
        displayName: "Pat Presenter",
        videoId: "abcdefghijk",
        bio: "<p>Maker of things</p>",
        headshotUrl: "/public/headshots/user-2"
      }
    ]
  }));
});

describe("public website", () => {
  it("leads with the next night and its tickets", async () => {
    renderAt("/");

    expect(await heading(upcoming.name, 2)).toBeInTheDocument();
    expect(screen.getByText(/Nine speakers, one unforgettable night/)).toBeInTheDocument();
    for (const link of screen.getAllByRole("link", { name: "Get tickets" })) {
      expect(link).toHaveAttribute("href", upcoming.ticketUrl);
    }
    expect(screen.getByRole("link", { name: "Volume 41" })).toHaveAttribute("href", "/events/v41");
    expect(screen.getByRole("link", { name: "Join the mailing list" })).toHaveAttribute(
      "href",
      "https://example.org/subscribe"
    );
  });

  it("links to the social accounts", async () => {
    renderAt("/");

    expect(await screen.findByRole("link", { name: "Facebook" })).toHaveAttribute(
      "href",
      "https://www.facebook.com/pknavl"
    );
    expect(screen.getByRole("link", { name: "Instagram" })).toHaveAttribute(
      "href",
      "https://www.instagram.com/pechakuchaavl"
    );
  });

  it("invites subscriptions when nothing is scheduled", async () => {
    apiMocks.fetchSite.mockResolvedValue({ ...site, upcomingEvents: [] });
    renderAt("/");

    expect(await heading("The next night is being planned", 2)).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Get tickets" })).not.toBeInTheDocument();
  });

  it("introduces the organizers, once there are any", async () => {
    renderAt("/organizers");

    expect(await screen.findByText("Olive Organizer")).toBeInTheDocument();
    expect(screen.getByText("Runs the nights")).toBeInTheDocument();
    const nav = screen.getByRole("navigation", { name: "Main" });
    expect(within(nav).getByRole("link", { name: "Organizers" })).toBeInTheDocument();
  });

  it("leaves organizers out of the menu when there are none", async () => {
    apiMocks.fetchSite.mockResolvedValue({ ...site, organizers: [] });
    renderAt("/");

    const nav = await screen.findByRole("navigation", { name: "Main" });
    expect(within(nav).getByRole("link", { name: "Present" })).toBeInTheDocument();
    expect(within(nav).queryByRole("link", { name: "Organizers" })).not.toBeInTheDocument();
  });

  it("searches past events", async () => {
    renderAt("/events");
    const search = await screen.findByRole("searchbox", { name: "Search past events" });
    fireEvent.change(search, { target: { value: "mule" } });
    expect(screen.getByRole("link", { name: "Volume 41" })).toBeInTheDocument();
    fireEvent.change(search, { target: { value: "nowhere" } });
    expect(screen.getByText("No past events match.")).toBeInTheDocument();
  });

  it("shows an event's venue and lineup", async () => {
    renderAt("/events/v42");

    expect(await screen.findByText("Pat Presenter")).toBeInTheDocument();
    expect(screen.getByTitle("Video of Pat Presenter’s talk")).toHaveAttribute(
      "src",
      "https://www.youtube-nocookie.com/embed/abcdefghijk"
    );
    expect(screen.getByText("185 Clingman Ave")).toBeInTheDocument();
    expect(screen.getByText("7:30 PM")).toBeInTheDocument();
    expect(screen.getByRole("img", { name: "Pat Presenter headshot" })).toHaveAttribute(
      "src",
      "https://app-api.example.org/public/headshots/user-2"
    );
  });

  it("stops selling tickets once a night is over", async () => {
    apiMocks.fetchSite.mockResolvedValue({ ...site, upcomingEvents: [] });
    renderAt("/events/v41");

    await heading("Volume 41");
    expect(screen.queryByRole("link", { name: "Get tickets" })).not.toBeInTheDocument();
  });

  it("says when an event can't be found", async () => {
    apiMocks.fetchEvent.mockRejectedValue(new Error("404"));
    renderAt("/events/nope");

    expect(await heading("Event not found")).toBeInTheDocument();
  });

  it("offers the proposal form to would-be presenters", async () => {
    renderAt("/be-a-presenter");

    expect(await screen.findByRole("link", { name: "Submit a proposal" })).toHaveAttribute(
      "href",
      expect.stringContaining("docs.google.com/forms")
    );
  });

  it("shows the sponsors", async () => {
    renderAt("/sponsors");

    expect(await screen.findByRole("link", { name: "Grey Eagle" })).toHaveAttribute(
      "href",
      "https://thegreyeagle.com"
    );
  });

  it.each([
    ["/what-is-pecha-kucha", "What is PechaKucha?"],
    ["/our-current-sponsors", "Put your name behind a good night"],
    ["/events/vol42", upcoming.name],
    ["/events/2017/11/30/v42", upcoming.name],
    ["/nothing-here", "Page not found"]
  ])("answers the old address %s", async (path, title) => {
    renderAt(path);

    expect(await heading(title)).toBeInTheDocument();
  });

  it("says when the site can't load", async () => {
    apiMocks.fetchSite.mockRejectedValue(new Error("down"));
    renderAt("/");

    expect(await screen.findByText(/temporarily unavailable/)).toBeInTheDocument();
  });
});

describe("formatting", () => {
  it("reads stored times and typed addresses", () => {
    expect(formatTime("00:05")).toBe("12:05 AM");
    expect(formatTime("7ish")).toBe("7ish");
    expect(safeUrl("example.org")).toBe("https://example.org");
    expect(safeUrl("data:text/html,x")).toBeUndefined();
  });
});
