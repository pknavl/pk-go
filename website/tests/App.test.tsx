import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { App } from "../src/App";
import { ProposalError } from "../src/lib/api";
import { formatTime, safeUrl } from "../src/lib/format";

const apiMocks = vi.hoisted(() => ({
  fetchSite: vi.fn(),
  fetchEvent: vi.fn(),
  getPublicApiUrl: vi.fn(() => "https://app-api.example.org"),
  getSubscribeUrl: vi.fn(() => "https://example.org/subscribe"),
  submitProposal: vi.fn(),
  fetchProposalsOpen: vi.fn()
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
  collaborators: ["adé PROJECT"],
  talks: [{ presenters: ["Robin Example"], title: "Maps of Moss" }],
  ticketUrl: "https://tickets.example.org/v41",
  status: "completed"
};

const site = {
  upcomingEvents: [upcoming],
  pastEvents: [past],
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
  apiMocks.fetchProposalsOpen.mockResolvedValue(true);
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
    expect(screen.getByRole("link", { name: "Volume 41 w/ adé PROJECT" })).toHaveAttribute(
      "href",
      "/events/v41"
    );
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
    expect(screen.getByRole("link", { name: "Volume 41 w/ adé PROJECT" })).toBeInTheDocument();
    fireEvent.change(search, { target: { value: "nowhere" } });
    expect(screen.getByText("No past events match.")).toBeInTheDocument();
  });

  it("searches by volume number alone when asked", async () => {
    renderAt("/events");
    const search = await screen.findByRole("searchbox", { name: "Search past events" });
    for (const value of ["v41", "V 41", "vol 41", "Vol. 41", "volume41"]) {
      fireEvent.change(search, { target: { value } });
      expect(screen.getByRole("link", { name: /Volume 41/ })).toBeInTheDocument();
    }
    for (const value of ["v4", "v20"]) {
      fireEvent.change(search, { target: { value } });
      expect(screen.getByText("No past events match.")).toBeInTheDocument();
    }
  });

  it("shows which talk matched, and nothing extra for other matches", async () => {
    renderAt("/events");
    const search = await screen.findByRole("searchbox", { name: "Search past events" });
    for (const value of ["robin", "maps of"]) {
      fireEvent.change(search, { target: { value } });
      const matched = screen.getByRole("list", { name: "Matching talks" });
      expect(matched).toHaveTextContent("Robin Example · Maps of Moss");
    }
    for (const value of ["ade project", "mule", "2026", "volume"]) {
      fireEvent.change(search, { target: { value } });
      expect(screen.getByRole("link", { name: /Volume 41/ })).toBeInTheDocument();
      expect(screen.queryByRole("list", { name: "Matching talks" })).not.toBeInTheDocument();
    }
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

  it("links a venue only to something real", async () => {
    renderAt("/events/v42");

    expect(await screen.findByRole("link", { name: "The Grey Eagle" })).toHaveAttribute(
      "href",
      "https://www.google.com/maps/search/?api=1&query=The%20Grey%20Eagle%2C%20185%20Clingman%20Ave"
    );
    cleanup();
    renderAt("/events/v41");
    expect(await screen.findByText("The Mule")).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "The Mule" })).not.toBeInTheDocument();
  });

  it("shows a formatted description, and photos at their own shape", async () => {
    apiMocks.fetchEvent.mockResolvedValue({
      ...upcoming,
      publicDescription: "<p>Come <strong>early</strong></p>",
      presenters: [{ displayName: "Pat Presenter", headshotUrl: "https://example.org/pat.jpg" }]
    });
    renderAt("/events/v42");

    expect((await screen.findByText("early")).tagName).toBe("STRONG");
    const photo = screen.getByRole("img", { name: "Pat Presenter headshot" });
    expect(photo).toHaveClass("h-auto", "w-full");
    expect(photo).not.toHaveClass("object-cover");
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

  it("invites people to sponsor", async () => {
    renderAt("/sponsors");

    expect(await screen.findByRole("link", { name: "I want to sponsor" })).toBeVisible();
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

describe("proposal form", () => {
  beforeEach(() => localStorage.clear());
  const type = (label: string, value: string) =>
    fireEvent.change(screen.getByRole("textbox", { name: label }), { target: { value } });
  const send = () => fireEvent.click(screen.getByRole("button", { name: "Submit proposal" }));

  async function fillIn() {
    renderAt("/be-a-presenter");
    await screen.findByRole("button", { name: "Submit proposal" });
    type("Name", "Pat Proposer");
    type("Email", "pat@example.org");
    type("Phone", "828-555-0123");
    type("Presentation Title", "Twenty kinds of moss");
    type("What’s the point?", "Moss is everywhere.");
    fireEvent.click(screen.getByRole("radio", { name: "Yes, I can meet this deadline!" }));
    fireEvent.click(screen.getByRole("radio", { name: "I might have to skip this one." }));
  }

  beforeEach(() => {
    apiMocks.submitProposal.mockReset().mockResolvedValue(undefined);
  });

  it("asks for an email instead while submissions are closed", async () => {
    apiMocks.fetchProposalsOpen.mockResolvedValue(false);
    renderAt("/be-a-presenter");

    expect(
      await screen.findByText(/not accepting proposals through the website/)
    ).toBeInTheDocument();
    expect(screen.getAllByRole("link", { name: "talk@pechakuchaavl.org" })).not.toHaveLength(0);
    expect(screen.queryByRole("button", { name: "Submit proposal" })).not.toBeInTheDocument();
  });

  it("still shows the form if it can't ask whether it is open", async () => {
    apiMocks.fetchProposalsOpen.mockRejectedValue(new Error("down"));
    renderAt("/be-a-presenter");

    expect(await screen.findByRole("button", { name: "Submit proposal" })).toBeInTheDocument();
  });

  it("keeps what was typed when refused because it has just closed", async () => {
    apiMocks.submitProposal.mockRejectedValue(new ProposalError("We're closed.", true));
    await fillIn();

    send();

    expect(await screen.findByRole("alert")).toHaveTextContent("What you wrote is still here");
    expect(screen.getByRole("textbox", { name: "Name" })).toHaveValue("Pat Proposer");
  });

  it("has replaced the Google form", async () => {
    renderAt("/be-a-presenter");

    await screen.findByRole("button", { name: "Submit proposal" });
    expect(document.body.innerHTML).not.toContain("docs.google.com");
  });

  it("asks for what is missing before sending", async () => {
    renderAt("/be-a-presenter");
    await screen.findByRole("button", { name: "Submit proposal" });

    send();

    expect(screen.getByText("Enter your name.")).toBeInTheDocument();
    expect(screen.getByRole("textbox", { name: "Name" })).toHaveAttribute("aria-invalid", "true");
    expect(screen.getByRole("textbox", { name: "Name" })).toHaveFocus();
    expect(screen.getAllByText("Choose one.")).toHaveLength(2);
    expect(apiMocks.submitProposal).not.toHaveBeenCalled();
  });

  it("sends the answers and says thank you", async () => {
    await fillIn();
    fireEvent.click(screen.getByRole("radio", { name: "Other" }));
    type("Tell us where", "A poster");

    send();

    expect(await screen.findByText("Thanks, we have your proposal!")).toBeInTheDocument();
    expect(apiMocks.submitProposal).toHaveBeenCalledWith(
      expect.objectContaining({
        name: "Pat Proposer",
        heardFrom: "other",
        heardFromOther: "A poster",
        imagesDeadline: "yes",
        rehearsals: "might_skip",
        leaveBlank: ""
      })
    );
  });

  it("keeps what was typed when sending fails", async () => {
    apiMocks.submitProposal.mockRejectedValue(new ProposalError("Please try again later."));
    await fillIn();

    send();

    expect(await screen.findByRole("alert")).toHaveTextContent("Please try again later.");
    await waitFor(() =>
      expect(screen.getByRole("button", { name: "Submit proposal" })).toBeEnabled()
    );
    expect(screen.getByRole("textbox", { name: "Name" })).toHaveValue("Pat Proposer");
  });

  it("keeps what was typed through a refresh and a failed send, until it arrives", async () => {
    apiMocks.submitProposal.mockRejectedValueOnce(new ProposalError("Please try again later."));
    await fillIn();
    send();
    await screen.findByRole("alert");

    cleanup();
    renderAt("/be-a-presenter");
    await screen.findByRole("button", { name: "Submit proposal" });
    expect(screen.getByRole("textbox", { name: "Name" })).toHaveValue("Pat Proposer");

    send();
    await screen.findByText("Thanks, we have your proposal!");
    expect(localStorage.getItem("pkgo:draft:public:proposal")).toBeNull();
  });

  it("forgets what was typed after a day", async () => {
    await fillIn();
    cleanup();
    const later = Date.now() + 25 * 60 * 60 * 1000;
    const clock = vi.spyOn(Date, "now").mockReturnValue(later);

    renderAt("/be-a-presenter");
    await screen.findByRole("button", { name: "Submit proposal" });

    expect(screen.getByRole("textbox", { name: "Name" })).toHaveValue("");
    expect(localStorage.getItem("pkgo:draft:public:proposal")).toBeNull();
    clock.mockRestore();
  });

  it("can start over from what was kept", async () => {
    await fillIn();
    expect(screen.queryByRole("button", { name: "Clear form" })).not.toBeInTheDocument();

    cleanup();
    renderAt("/be-a-presenter");
    fireEvent.click(await screen.findByRole("button", { name: "Clear form" }));

    expect(screen.getByRole("textbox", { name: "Name" })).toHaveValue("");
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
