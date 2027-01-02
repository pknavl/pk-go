import "./support/mocks";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi, onTestFinished } from "vitest";
import apiMock from "./support/apiMock";
import { grant, heading, renderApp, resetMocks, signInAs } from "./support/render";

const navNames = () =>
  within(screen.getByRole("navigation", { name: "Main" }))
    .getAllByRole("link")
    // The app's name at the top is a way home, not one of the areas.
    .filter((link) => link.getAttribute("aria-label") !== "PK GO home")
    .map((link) => link.textContent);

const organizerAreas = [
  "Events",
  "Vol. 42 Sep 1",
  "Proposals",
  "Expenses",
  "Website",
  "Contacts",
  "Users & Access",
  "Audit Log"
];

describe("navigation", () => {
  beforeEach(resetMocks);

  it.each([
    ["organizer", [grant("organizer")], ["Home", "Tasks", "Calendar", ...organizerAreas]],
    ["admin", [grant("admin")], ["Home", "Tasks", "Calendar", ...organizerAreas]],
    ["presenter", [grant("presenter")], ["Home", "Tasks", "Calendar", "Presentations"]],
    ["volunteer", [grant("volunteer")], ["Home", "Tasks", "Calendar"]],
    ["emcee", [grant("emcee")], ["Home", "Tasks", "Calendar"]]
  ])("shows the %s areas", async (_role, grants, expected) => {
    await signInAs(grants);
    renderApp();
    await heading(/Welcome/);

    // The events listed for organizers arrive after the page does.
    await waitFor(() => expect(navNames()).toEqual(expected));
  });

  it("ignores expired grants", async () => {
    await signInAs([{ ...grant("organizer"), expiresAt: "2020-01-01T00:00:00.000Z" } as any]);
    renderApp();
    await heading(/Welcome/);

    expect(navNames()).toEqual(["Home", "Tasks", "Calendar"]);
  });

  it("sends people away from pages they may not use, without loading their data", async () => {
    await signInAs([grant("volunteer")]);
    renderApp("/users");

    expect(await heading(/Welcome/)).toBeInTheDocument();
    expect(apiMock.listUsers).not.toHaveBeenCalled();
  });

  it("loads only the data of the page being shown", async () => {
    await signInAs([grant("organizer")]);
    renderApp("/profile");
    await heading("Profile");

    expect(apiMock.listExpenses).not.toHaveBeenCalled();
    expect(apiMock.getRedirects).not.toHaveBeenCalled();
    expect(apiMock.getEventDashboard).not.toHaveBeenCalled();
  });

  it("goes home from the app's logo and name", async () => {
    await signInAs([grant("organizer")]);
    renderApp("/expenses");
    await heading("Expenses");

    fireEvent.click(screen.getAllByRole("link", { name: "PK GO home" })[0]!);

    expect(await heading(/Welcome/)).toBeInTheDocument();
  });

  it("moves between pages and marks the current one", async () => {
    await signInAs([grant("organizer")]);
    renderApp();
    await heading(/Welcome/);
    fireEvent.click(screen.getByRole("link", { name: "Expenses" }));

    expect(await heading("Expenses")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Expenses" })).toHaveAttribute("aria-current", "page");
    expect(screen.getByRole("link", { name: "Home" })).not.toHaveAttribute("aria-current");
  });

  it("collapses the left panel and remembers it", async () => {
    await signInAs([grant("organizer")]);
    const first = renderApp();
    await heading(/Welcome/);
    const collapse = screen.getByRole("button", { name: "Collapse navigation" });
    expect(collapse).toHaveAttribute("aria-expanded", "true");

    fireEvent.click(collapse);

    expect(screen.getByRole("button", { name: "Expand navigation" })).toHaveAttribute(
      "aria-expanded",
      "false"
    );
    // Items keep their names for screen readers and gain a tooltip.
    expect(screen.getByRole("link", { name: "Tasks" })).toHaveAttribute("title", "Tasks");

    first.unmount();
    renderApp();
    await heading(/Welcome/);
    expect(screen.getByRole("button", { name: "Expand navigation" })).toBeInTheDocument();
  });

  it("opens the same navigation from a menu button on small screens", async () => {
    await signInAs([grant("organizer")]);
    renderApp();
    await heading(/Welcome/);
    fireEvent.click(screen.getByRole("button", { name: "Open navigation" }));
    const drawer = await screen.findByRole("dialog");
    fireEvent.click(within(drawer).getByRole("link", { name: "Calendar" }));

    expect(await heading("Calendar")).toBeInTheDocument();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("shows a silhouette when there is no profile photo", async () => {
    // Removed, so that no Gravatar is looked up in its place.
    await signInAs([grant("organizer")], { photoRemoved: true });
    renderApp();
    await heading(/Welcome/);

    expect(screen.getAllByTestId("avatar-placeholder").length).toBeGreaterThan(0);
  });

  it("lists keyboard shortcuts for the visible areas", async () => {
    await signInAs([grant("presenter")]);
    renderApp();
    await heading(/Welcome/);
    fireEvent.keyDown(window, { key: "?" });
    const dialog = await screen.findByRole("dialog", { name: "Keyboard shortcuts" });

    expect(within(dialog).getByText("g then r")).toBeInTheDocument();
    expect(within(dialog).queryByText("g then u")).not.toBeInTheDocument();
  });

  it("changes page with g-then-key shortcuts, but not while typing", async () => {
    await signInAs([grant("organizer")]);
    renderApp("/users");
    await heading("Users & Access");
    const search = screen.getByLabelText("Search");
    fireEvent.keyDown(search, { key: "g" });
    fireEvent.keyDown(search, { key: "t" });
    expect(screen.queryByRole("heading", { name: "Tasks" })).not.toBeInTheDocument();

    fireEvent.keyDown(window, { key: "g" });
    fireEvent.keyDown(window, { key: "t" });
    expect(await heading("Tasks")).toBeInTheDocument();
  });

  it("hints at the next key after g, until a key press or click", async () => {
    await signInAs([grant("organizer")]);
    renderApp();
    await heading(/Welcome/);
    const hints = () => screen.queryAllByTestId("key-hint").map((hint) => hint.textContent);
    const press = (key: string, repeat = false) => fireEvent.keyDown(window, { key, repeat });

    press("g");
    // The organizer's navigation items, then the account pages.
    expect(hints()).toEqual(["h", "t", "a", "e", "o", "x", "w", "c", "u", "l", "p", "s"]);
    press("g", true);
    expect(hints()).not.toEqual([]);

    for (const key of ["z", "Escape", "Shift", "g"]) {
      press(key);
      expect(hints()).toEqual([]);
      press("g");
    }

    fireEvent.pointerDown(document.body);
    expect(hints()).toEqual([]);
    // The click also ends the sequence, so this "t" goes nowhere.
    press("t");
    expect(screen.queryByRole("heading", { name: "Tasks" })).not.toBeInTheDocument();

    press("g");
    press("t");
    expect(await heading("Tasks")).toBeInTheDocument();
    expect(hints()).toEqual([]);
  });

  it("goes to an event, or the list of them, with a key after g then e", async () => {
    await signInAs([grant("organizer")]);
    renderApp();
    // The one event is past by now, so it is the most recent: 0.
    await screen.findByRole("link", { name: /Vol\. 42/ });
    const press = (...keys: string[]) => keys.forEach((key) => fireEvent.keyDown(window, { key }));
    const hints = () => screen.queryAllByTestId("key-hint").map((hint) => hint.textContent);

    press("g", "e");
    expect(hints()).toEqual(["e", "0"]);
    press("Enter");
    expect(await heading("Events")).toBeInTheDocument();
    expect(hints()).toEqual([]);

    press("g", "e", "0");
    expect(await heading("PechaKucha Night Vol. 42")).toBeInTheDocument();

    press("g", "e", "e");
    expect(await heading("Events")).toBeInTheDocument();
  });

  it("contains a page that fails to render and recovers on the next page", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    // jsdom prints the expected error itself unless the event is cancelled.
    const expected = (event: ErrorEvent) => {
      if (event.message.includes("unreadable response")) {
        event.preventDefault();
      }
    };
    window.addEventListener("error", expected);
    onTestFinished(() => window.removeEventListener("error", expected));
    await signInAs([grant("organizer")]);
    // A response the page cannot read.
    apiMock.getRedirects.mockResolvedValue({
      ok: true,
      get mappings(): string {
        throw new Error("unreadable response");
      }
    });
    renderApp("/site");

    expect(await screen.findByRole("alert")).toHaveTextContent("This page couldn't be shown.");
    expect(screen.getByRole("button", { name: "Reload" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("link", { name: "Calendar" }));
    expect(await heading("Calendar")).toBeInTheDocument();
  });

  it("explains an unknown address", async () => {
    await signInAs([grant("organizer")]);
    renderApp("/nowhere");

    expect(await heading("Page not found")).toBeInTheDocument();
  });
});

describe("the audit log", () => {
  beforeEach(resetMocks);

  it("opens on recent changes to anything, and pages back through them", async () => {
    const entry = (n: number) => ({
      auditId: `a${n}`,
      actorUserId: "user-1",
      entityType: "Venue",
      entityId: `v${n}`,
      action: "create",
      after: { name: `Hall ${n}` },
      timestamp: `2026-01-0${n}T00:00:00.000Z`
    });
    apiMock.listRecentAudit
      .mockResolvedValueOnce({ ok: true, entries: [entry(2)], next: "page-2" } as never)
      .mockResolvedValueOnce({ ok: true, entries: [entry(1)] } as never);
    await signInAs([grant("organizer")]);
    renderApp("/audit");

    fireEvent.click(await screen.findByRole("button", { name: "Show older changes" }));

    expect(await screen.findByRole("button", { name: "Venue: Hall 1" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Venue: Hall 2" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Show older changes" })).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Venue: Hall 1" }));

    await waitFor(() =>
      expect(apiMock.listAudit).toHaveBeenCalledWith(
        expect.objectContaining({ entityType: "Venue", entityId: "v1" })
      )
    );
  });
});
