import { act, cleanup, fireEvent, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { heading, renderApp, resetMocks, signInAs, grant } from "./support/render";
import apiMock from "./support/apiMock";
import authMock from "./support/authMock";

vi.mock("../src/lib/api", async () => (await import("./support/apiMock")).default);
vi.mock("../src/lib/auth", async () => (await import("./support/authMock")).default);

const pronouns = () => screen.findByRole("textbox", { name: "Pronouns" });
const type = async (value: string) => fireEvent.change(await pronouns(), { target: { value } });
const save = () => fireEvent.click(screen.getByRole("button", { name: "Save Profile" }));

/** As a refresh, or coming back later. */
function reopen() {
  cleanup();
  renderApp("/profile");
}

describe("unsaved typing", () => {
  beforeEach(async () => {
    resetMocks();
    await signInAs([grant("organizer")]);
  });

  it("survives a refresh, and a save that never reached the server", async () => {
    apiMock.patchMe.mockRejectedValue(new TypeError("Failed to fetch"));
    renderApp("/profile");
    await type("she/they");
    save();
    expect(await screen.findByText("Failed to fetch")).toBeInTheDocument();

    reopen();

    expect(await pronouns()).toHaveValue("she/they");
  });

  it("is forgotten once the server has it", async () => {
    apiMock.patchMe.mockResolvedValue({ ok: true } as never);
    renderApp("/profile");
    await type("she/they");
    save();

    await waitFor(() => expect(Object.keys(localStorage).join()).not.toContain("pkgo:draft"));
  });

  it("outlasts a dropped session, unseen by anyone else", async () => {
    renderApp("/profile");
    await type("she/they");
    act(() => {
      window.dispatchEvent(new Event(apiMock.SESSION_REVOKED_EVENT));
    });
    await heading("Sign in to your account");

    const me = await apiMock.getMe();
    apiMock.getMe.mockResolvedValue({ ...me, user: { ...me.user, userId: "user-2" } } as never);
    reopen();
    expect(await pronouns()).toHaveValue("they/them");

    apiMock.getMe.mockResolvedValue(me as never);
    reopen();
    expect(await pronouns()).toHaveValue("she/they");
  });

  it("is cleared by choosing to sign out", async () => {
    renderApp("/profile");
    await type("she/they");

    fireEvent.click(screen.getByRole("button", { name: "Account menu" }));
    fireEvent.click(await screen.findByRole("menuitem", { name: "Sign Out" }));
    await heading("Sign in to your account");

    expect(authMock.logout).toHaveBeenCalled();
    expect(Object.keys(localStorage).join()).not.toContain("pkgo:draft");
  });
});
