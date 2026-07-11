import { render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { App } from "../src/App";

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

const site = {
  upcomingEvents: [
    {
      slug: "v42",
      name: "PechaKucha Night Vol. 42",
      isVolume: true,
      volumeNumber: 42,
      date: "2099-09-01T00:00:00.000Z",
      venueName: "The Grey Eagle",
      publicDescription: "Nine speakers, one unforgettable night.",
      status: "planned"
    }
  ],
  pastEvents: [
    {
      slug: "v41",
      name: "Volume 41",
      isVolume: true,
      volumeNumber: 41,
      date: "2026-05-22T00:00:00.000Z",
      venueName: "The Grey Eagle",
      status: "completed"
    }
  ],
  sponsors: [
    {
      name: "Grey Eagle",
      tier: "venue",
      url: "https://thegreyeagle.com"
    }
  ],
  pages: [
    {
      pageId: "what-is-pechakucha",
      title: "What is PechaKucha?",
      bodyHtml: "<p>20 slides x 20 seconds.</p>"
    }
  ]
};

beforeEach(() => {
  window.location.hash = "";
  apiMocks.fetchSite.mockResolvedValue(site);
  apiMocks.fetchEvent.mockResolvedValue({
    ...site.upcomingEvents[0],
    presenters: [
      {
        displayName: "Pat Presenter",
        bio: "<p>Maker of things</p>",
        headshotUrl: "https://example.org/pat.jpg"
      }
    ]
  });
});

describe("public website", () => {
  it("renders upcoming and past events on the home page", async () => {
    render(<App />);

    expect(await screen.findByText(/Vol\. 42/)).toBeInTheDocument();
    expect(screen.getByText(/Volume 41/)).toBeInTheDocument();
    expect(screen.getByText(/Nine speakers, one unforgettable night/)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Subscribe/i })).toHaveAttribute(
      "href",
      "https://example.org/subscribe"
    );
  });

  it("shows nav links only for published pages", async () => {
    render(<App />);

    await screen.findByText(/Vol\. 42/);
    expect(screen.getByRole("link", { name: /What is PechaKucha\?/i })).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /Be a Presenter/i })).not.toBeInTheDocument();
  });

  it("renders an event detail page with presenters", async () => {
    window.location.hash = "#/events/v42";
    render(<App />);

    expect(await screen.findByText(/Pat Presenter/)).toBeInTheDocument();
    expect(screen.getByText(/Maker of things/)).toBeInTheDocument();
    expect(apiMocks.fetchEvent).toHaveBeenCalledWith("v42");
  });

  it("renders a published static page", async () => {
    window.location.hash = "#/pages/what-is-pechakucha";
    render(<App />);

    expect(
      await screen.findByRole("heading", { name: /What is PechaKucha\?/i, level: 1 })
    ).toBeInTheDocument();
    expect(screen.getByText(/20 slides x 20 seconds/)).toBeInTheDocument();
  });

  it("renders the sponsors page", async () => {
    window.location.hash = "#/sponsors";
    render(<App />);

    await waitFor(() => {
      expect(screen.getByRole("link", { name: /Grey Eagle/i })).toHaveAttribute(
        "href",
        "https://thegreyeagle.com"
      );
    });
  });
});
