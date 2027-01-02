import { defaultAccent } from "../src/lib/appearance";
import "./support/mocks";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import apiMock from "./support/apiMock";
import authMock from "./support/authMock";
import { grant, heading, renderApp, resetMocks, signInAs } from "./support/render";

const type = (label: string | RegExp, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });

const press = async (name: string | RegExp) => {
  const button = await screen.findByRole("button", { name });
  await waitFor(() => expect(button).toBeEnabled());
  fireEvent.click(button);
};

async function openProfile() {
  renderApp("/profile");
  await heading("Profile");
}

async function openSettings() {
  renderApp("/settings");
  await heading("Settings");
}

describe("profile and settings", () => {
  beforeEach(async () => {
    resetMocks();
    await signInAs([grant("organizer")]);
  });

  it("says which required fields are missing", async () => {
    renderApp("/profile");
    await heading("Profile");
    type("Display Name", " ");
    type("Email", "");

    expect(screen.getByText("Display name is required.")).toBeInTheDocument();
    expect(screen.getByText("Email is required.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Save Profile" })).toBeDisabled();
  });

  it("saves the display name and phone", async () => {
    await openProfile();
    type("Display Name", "Alex O");
    type("Phone", "(828) 555.0123");
    fireEvent.blur(screen.getByLabelText("Phone"));
    expect(screen.getByLabelText("Phone")).toHaveValue("828-555-0123");
    await press("Save Profile");

    await waitFor(() =>
      expect(apiMock.patchMe).toHaveBeenCalledWith(
        expect.objectContaining({
          body: {
            // Read from "Alex Organizer", which is plainly two names.
            firstName: "Alex",
            lastName: "Organizer",
            displayName: "Alex O",
            phone: "828-555-0123",
            dietaryRestrictions: "",
            pronouns: "they/them",
            socialLinks: { instagram: "" },
            bio: ""
          }
        })
      )
    );
    expect(authMock.startEmailChange).not.toHaveBeenCalled();
  });

  it("enables saving only while there are unsaved edits", async () => {
    await openProfile();
    const save = screen.getByRole("button", { name: "Save Profile" });
    expect(save).toBeDisabled();

    expect(screen.getByLabelText("First Name")).toHaveValue("Alex");
    type("First Name", "Al");
    expect(save).toBeEnabled();
    type("First Name", "Alex ");
    expect(save).toBeDisabled();
  });

  it("blocks saving an invalid email or phone, and shows no role badges", async () => {
    await openProfile();
    const save = screen.getByRole("button", { name: "Save Profile" });

    type("Email", "alex@nowhere");
    expect(screen.getByText("Enter a valid email address.")).toBeInTheDocument();
    expect(save).toBeDisabled();
    type("Email", "organizer@example.org");
    type("Phone", "12345");
    expect(screen.getByText("Enter a 10-digit phone number.")).toBeInTheDocument();
    expect(save).toBeDisabled();
    expect(screen.queryByText(/^Organizer$/)).not.toBeInTheDocument();
  });

  it("changes the email only after the emailed code is verified", async () => {
    await openProfile();
    type("Email", "New@Example.org");
    await press("Save Profile");
    const form = within(await screen.findByRole("dialog", { name: "Verify your new email" }));
    expect(authMock.startEmailChange).toHaveBeenCalledWith({ email: "new@example.org" });
    expect(apiMock.syncMyEmail).not.toHaveBeenCalled();

    // A failure after Cognito accepts the code can be retried without reusing it.
    apiMock.syncMyEmail.mockRejectedValueOnce(new Error("Network down"));
    fireEvent.change(form.getByLabelText("Email code"), { target: { value: "123456" } });
    fireEvent.click(form.getByRole("button", { name: "Verify Email" }));
    await screen.findByText("Network down");
    await waitFor(() => expect(form.getByRole("button", { name: "Verify Email" })).toBeEnabled());
    fireEvent.click(form.getByRole("button", { name: "Verify Email" }));

    expect(await screen.findByText("Email address changed")).toBeInTheDocument();
    expect(authMock.confirmEmailChange).toHaveBeenCalledTimes(1);
    expect(authMock.refreshSession).toHaveBeenCalled();
  });

  it("goes back to the saved email when verification is cancelled", async () => {
    await openProfile();
    type("Email", "new@example.org");
    await press("Save Profile");
    const dialog = within(await screen.findByRole("dialog", { name: "Verify your new email" }));
    fireEvent.click(dialog.getByRole("button", { name: "Cancel" }));

    await waitFor(() =>
      expect(screen.getByLabelText("Email")).toHaveValue("organizer@example.org")
    );
    expect(screen.getByRole("button", { name: "Save Profile" })).toBeDisabled();
    expect(apiMock.syncMyEmail).not.toHaveBeenCalled();
  });

  it("removes the photo", async () => {
    await signInAs([grant("organizer")], { photoUrl: "https://uploads.example.org/me.jpg" });
    await openProfile();
    await press("Remove photo");

    await waitFor(() =>
      expect(apiMock.patchMe).toHaveBeenCalledWith(
        expect.objectContaining({ body: { photoUrl: "" } })
      )
    );
  });

  const gravatar = (selector: string) =>
    document.querySelector<HTMLImageElement>(`main ${selector}[src^="https://gravatar.com/"]`);
  const probe = () => gravatar("img[hidden]");

  it("shows a Gravatar that can be removed, and a silhouette when there is none", async () => {
    await openProfile();
    await waitFor(() => expect(probe()).not.toBeNull());
    // SHA-256 of organizer@example.org, asking for a 404 when there is no picture.
    expect(probe()!.src).toMatch(/avatar\/[0-9a-f]{64}\?s=256&d=404$/);
    expect(screen.queryByRole("button", { name: "Remove photo" })).not.toBeInTheDocument();

    fireEvent.load(probe()!);
    expect(screen.getByRole("button", { name: "Remove photo" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Use Gravatar" })).not.toBeInTheDocument();
    fireEvent.error(gravatar("img:not([hidden])")!);
    expect(gravatar("img:not([hidden])")).toBeNull();
  });

  it.each([
    ["the photo was removed", { photoRemoved: true }],
    ["a photo was uploaded", { photoUrl: "https://uploads.example.org/me.jpg" }]
  ])("offers to go back to Gravatar after %s", async (_when, user) => {
    await signInAs([grant("organizer")], user);
    await openProfile();
    await waitFor(() => expect(probe()).not.toBeNull());
    // Nothing is offered until there is known to be a picture.
    expect(screen.queryByRole("button", { name: "Use Gravatar" })).not.toBeInTheDocument();

    fireEvent.load(probe()!);
    await press("Use Gravatar");

    await waitFor(() =>
      expect(apiMock.patchMe).toHaveBeenCalledWith(
        expect.objectContaining({ body: { useGravatar: true } })
      )
    );
  });

  it("uploads the photo from the editor", async () => {
    vi.stubGlobal(
      "createImageBitmap",
      vi.fn(async () => ({ width: 800, height: 600 }))
    );
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(null);
    vi.spyOn(HTMLCanvasElement.prototype, "toBlob").mockImplementation((done) =>
      done(new Blob(["jpeg"], { type: "image/jpeg" }))
    );
    await openProfile();
    fireEvent.change(screen.getByLabelText("Profile photo"), {
      target: { files: [new File(["x"], "me.png", { type: "image/png" })] }
    });
    await screen.findByRole("dialog", { name: "Edit photo" });
    await press("Rotate right");
    await press("Save photo");

    await waitFor(() =>
      expect(apiMock.patchMe).toHaveBeenCalledWith(
        expect.objectContaining({
          body: expect.objectContaining({
            photoUrl: "https://uploads.example.org/me.jpg",
            photoOriginalUrl: "https://uploads.example.org/me.jpg"
          })
        })
      )
    );
    expect(apiMock.createProfilePhotoUpload).toHaveBeenCalledWith(
      expect.objectContaining({ contentLength: 4 })
    );
  });

  it("opens the whole picture again to change its crop", async () => {
    vi.stubGlobal(
      "createImageBitmap",
      vi.fn(async () => ({ width: 800, height: 600 }))
    );
    const fetched = vi.fn(async () => new Response("jpeg"));
    vi.stubGlobal("fetch", fetched);
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(null);
    vi.spyOn(HTMLCanvasElement.prototype, "toBlob").mockImplementation((done) =>
      done(new Blob(["jpeg"], { type: "image/jpeg" }))
    );
    const whole = "https://uploads.example.org/whole.jpg";
    await signInAs([grant("organizer")], {
      photoUrl: "https://uploads.example.org/crop.jpg",
      photoOriginalUrl: whole
    });
    await openProfile();

    await press("Edit crop");
    await screen.findByRole("dialog", { name: "Edit photo" });
    await press("Save photo");

    await waitFor(() =>
      expect(apiMock.patchMe).toHaveBeenCalledWith(
        expect.objectContaining({ body: expect.objectContaining({ photoOriginalUrl: whole }) })
      )
    );
    expect(fetched).toHaveBeenCalledWith(whole, { cache: "reload" });
    // Only the new square is uploaded.
    expect(apiMock.createProfilePhotoUpload).toHaveBeenCalledTimes(1);
  });

  it("needs a confirmed phone number for SMS reminders", async () => {
    await openSettings();

    expect(screen.getByRole("checkbox", { name: "SMS reminders" })).toHaveAttribute(
      "aria-disabled",
      "true"
    );
  });

  it("saves a notification preference as soon as it changes", async () => {
    await signInAs([grant("organizer")], {
      phoneConfirmedAt: "2026-01-01T00:00:00.000Z",
      slackVerifiedAt: "2026-01-01T00:00:00.000Z"
    });
    await openSettings();
    await screen.findByText("Connected");
    fireEvent.click(screen.getByRole("checkbox", { name: "SMS reminders" }));

    expect(await screen.findByText("Notification preferences saved")).toBeInTheDocument();
    expect(apiMock.patchMe).toHaveBeenCalledWith(
      expect.objectContaining({
        body: { notificationPreferences: { channels: { email: true, sms: false, slack: true } } }
      })
    );
  });

  it("asks before turning off the last reminder", async () => {
    await openSettings();
    const email = () => screen.getByRole("checkbox", { name: "Email reminders" });
    fireEvent.click(email());
    const dialog = () => screen.findByRole("dialog", { name: "Turn off all reminders?" });
    fireEvent.click(within(await dialog()).getByRole("button", { name: "Keep Reminders" }));

    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(apiMock.patchMe).not.toHaveBeenCalled();
    expect(email()).toBeChecked();

    fireEvent.click(email());
    fireEvent.click(within(await dialog()).getByRole("button", { name: "Turn Off Reminders" }));
    await waitFor(() => expect(apiMock.patchMe).toHaveBeenCalled());
  });

  it("offers no Slack options to non-organizers and omits the channel on save", async () => {
    await signInAs([grant("presenter")], { phoneConfirmedAt: "2026-01-01T00:00:00.000Z" });
    await openSettings();

    expect(screen.queryByRole("checkbox", { name: "Slack reminders" })).not.toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Slack" })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("checkbox", { name: "SMS reminders" }));

    await waitFor(() =>
      expect(apiMock.patchMe).toHaveBeenCalledWith(
        expect.objectContaining({
          body: { notificationPreferences: { channels: { email: true, sms: false } } }
        })
      )
    );
  });

  it("tells an admin how to set Slack up where the workspace has none", async () => {
    apiMock.getSlackStatus.mockResolvedValue({
      ok: true,
      workspaceConfigured: false,
      signInConfigured: false
    });
    await signInAs([grant("admin")]);
    await openSettings();

    expect(await screen.findByRole("link", { name: "Setup Instructions" })).toHaveAttribute(
      "href",
      expect.stringContaining("docs/deployment.md#slack")
    );
    expect(screen.queryByRole("checkbox", { name: "Slack reminders" })).not.toBeInTheDocument();
  });

  it("says nothing about Slack where the workspace has none", async () => {
    apiMock.getSlackStatus.mockResolvedValue({
      ok: true,
      workspaceConfigured: false,
      signInConfigured: false
    });
    await openSettings();
    await waitFor(() => expect(apiMock.getSlackStatus).toHaveBeenCalled());

    expect(screen.queryByRole("heading", { name: "Slack" })).not.toBeInTheDocument();
    expect(screen.queryByRole("checkbox", { name: "Slack reminders" })).not.toBeInTheDocument();
  });

  it("keeps Slack reminders off until Slack is confirmed", async () => {
    await openSettings();

    await screen.findByRole("button", { name: "Connect Slack" });
    const reminders = screen.getByRole("checkbox", { name: "Slack reminders" });
    expect(reminders).toHaveAttribute("aria-disabled", "true");
    expect(reminders).not.toBeChecked();
  });

  it("connects by email and disconnects", async () => {
    await openSettings();
    await press("Connect Slack");
    expect(await screen.findByText("Slack connected as Alice")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Sign in with Slack" })).not.toBeInTheDocument();

    await signInAs([grant("organizer")], { slackVerifiedAt: "2026-01-01T00:00:00.000Z" });
    await press("Connect Slack");
    await press("Disconnect");
    await waitFor(() => expect(apiMock.unlinkSlack).toHaveBeenCalled());
  });

  it("offers Sign in with Slack once the email match fails", async () => {
    apiMock.linkSlackByEmail.mockRejectedValue(new Error("No Slack workspace member"));
    const assign = vi.fn();
    vi.stubGlobal("location", { ...window.location, origin: "https://app.example.org", assign });
    await openSettings();
    await press("Connect Slack");
    await press("Sign in with Slack");

    await waitFor(() => expect(assign).toHaveBeenCalledWith("https://slack.com/openid/connect"));
    expect(apiMock.startSlackSignIn).toHaveBeenCalledWith(
      expect.objectContaining({ redirectUri: "https://app.example.org/settings" })
    );
    vi.unstubAllGlobals();
  });

  it("finishes Sign in with Slack on the way back", async () => {
    renderApp("/settings?code=abc&state=xyz");

    expect(await screen.findByText("Slack connected")).toBeInTheDocument();
    expect(apiMock.completeSlackSignIn).toHaveBeenCalledTimes(1);
    expect(apiMock.completeSlackSignIn).toHaveBeenCalledWith(
      expect.objectContaining({ code: "abc", state: "xyz" })
    );
  });

  it("shows Slack to someone it has been switched on for", async () => {
    await signInAs([grant("emcee")], { slackEnabled: true });
    await openSettings();

    expect(await screen.findByRole("button", { name: "Connect Slack" })).toBeInTheDocument();
    expect(screen.getByRole("checkbox", { name: "Slack reminders" })).toBeInTheDocument();
  });

  it("lets someone without a password add one", async () => {
    authMock.hasPassword.mockResolvedValueOnce(false);
    await openSettings();
    await heading("Add a password");

    expect(screen.queryByLabelText("Current password")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Forgot Password?" })).not.toBeInTheDocument();
    type("New password", "New-secret1");
    await press("Add Password");

    expect(await screen.findByText("Password added")).toBeInTheDocument();
    expect(authMock.addPassword).toHaveBeenCalledWith({ newPassword: "New-secret1" });
    expect(authMock.changePassword).not.toHaveBeenCalled();
  });

  it("applies and saves the theme and accent color", async () => {
    await openSettings();
    const root = document.documentElement;

    fireEvent.click(screen.getByRole("radio", { name: "Dark" }));
    await waitFor(() => expect(root).toHaveClass("dark"));
    await waitFor(() =>
      expect(apiMock.patchMe).toHaveBeenCalledWith(
        expect.objectContaining({
          body: {
            appearance: { theme: "dark", accentColor: defaultAccent("user-1"), timeFormat: "12h" }
          }
        })
      )
    );
  });

  it("shows each accent's shade for the scheme on screen", async () => {
    await signInAs([grant("organizer")], {
      appearance: { theme: "dark", accentColor: "teal" }
    });
    await openSettings();

    expect(document.documentElement).toHaveClass("dark");
    expect(document.documentElement.style.getPropertyValue("--color-accent")).toBe("#2dd4bf");
    expect(screen.getByRole("radio", { name: "Teal" })).toBeChecked();
    expect(screen.getByRole("radio", { name: "Blue" })).toHaveStyle({
      backgroundColor: "#60a5fa"
    });
  });

  it("colors the tab icon to match the accent and scheme", async () => {
    const icon = document.head.appendChild(document.createElement("link"));
    icon.rel = "icon";
    await signInAs([grant("organizer")], {
      appearance: { theme: "dark", accentColor: "teal" }
    });
    await openSettings();

    const svg = decodeURIComponent(icon.getAttribute("href") ?? "");
    expect(svg).toContain('fill="#2dd4bf"');
    expect(svg).toContain('fill="#09090b"');
    icon.remove();
  });

  it("changes the password", async () => {
    await openSettings();
    type("Current password", "old-secret");
    type("New password", "new-secret");
    await press("Update Password");

    expect(await screen.findByText("Password changed")).toBeInTheDocument();
    expect(authMock.changePassword).toHaveBeenCalledWith({
      oldPassword: "old-secret",
      newPassword: "new-secret"
    });
  });

  it("resets the password with an emailed code", async () => {
    await openSettings();
    await press("Forgot Password?");
    const form = within(await screen.findByRole("dialog", { name: "Reset password" }));
    fireEvent.change(form.getByLabelText("Email code"), { target: { value: "111222" } });
    fireEvent.change(form.getByLabelText("New password"), { target: { value: "Next-secret1" } });
    fireEvent.click(form.getByRole("button", { name: "Save Password" }));

    await waitFor(() =>
      expect(authMock.confirmPasswordReset).toHaveBeenCalledWith({
        username: "organizer@example.org",
        code: "111222",
        password: "Next-secret1"
      })
    );
  });
});

describe("presenter self-service", () => {
  beforeEach(async () => {
    resetMocks();
    await signInAs([grant("presenter")]);
  });

  it("points to the tasks area rather than listing tasks again", async () => {
    renderApp("/presentations");
    await heading("My presentation");

    expect(screen.getByRole("link", { name: /unfinished task/ })).toHaveAttribute(
      "href",
      "/tasks?event=event-1"
    );
    expect(screen.queryByText("RSVP to rehearsals")).not.toBeInTheDocument();
    // With one event there is nothing to choose between.
    expect(screen.queryByLabelText("Event")).not.toBeInTheDocument();
  });

  it("asks which event only of someone presenting at several", async () => {
    const answered = await apiMock.listPresenterMeEvents();
    const [first] = answered.events;
    apiMock.listPresenterMeEvents.mockResolvedValue({
      ...answered,
      events: [
        first!,
        { ...first!, event: { ...first!.event, eventId: "event-2", name: "The next one" } }
      ]
    });
    renderApp("/presentations");

    expect(await screen.findByLabelText("Event")).toBeInTheDocument();
  });

  it("shows the shared template and what has been handed in", async () => {
    renderApp("/presentations");

    expect(await screen.findByRole("link", { name: "Open shared PowerPoint" })).toHaveAttribute(
      "href",
      "https://1drv.ms/share/abc"
    );
    expect(screen.getByText(/Last modified/)).toBeInTheDocument();
    expect(within(screen.getByRole("list", { name: "History" })).getByText("deck.pdf"));
    // Folded away while there are no pictures to show.
    expect(screen.queryByRole("list", { name: "Slide preview" })).not.toBeInTheDocument();
    await press("Show slides");
    expect(
      within(screen.getByRole("list", { name: "Slide preview" })).getAllByRole("listitem")
    ).toHaveLength(20);
  });

  it("takes the talk's title and description once the night is over", async () => {
    renderApp("/presentations");
    await screen.findByLabelText("Title");
    type("Title", "City gardens");
    type("Description", "What grows between the pavements.");
    await press("Save video details");

    await waitFor(() =>
      expect(apiMock.patchPresentation).toHaveBeenCalledWith(
        expect.objectContaining({
          body: { title: "City gardens", description: "What grows between the pavements." }
        })
      )
    );
  });

  it("keeps tips for presenters in a guide", async () => {
    renderApp("/presentations?tab=guide");

    expect(await screen.findByText("20 slides, shown for 20 seconds each.")).toBeInTheDocument();
  });

  it("adds a link to the presentation", async () => {
    renderApp("/presentations");
    await screen.findByLabelText("Or add a link");
    type("Or add a link", "https://example.org/slides");
    await press("Add link");

    await waitFor(() =>
      expect(apiMock.addPresentationMaterial).toHaveBeenCalledWith(
        expect.objectContaining({
          presentationId: "presentation_user-1",
          body: { kind: "link", value: "https://example.org/slides" }
        })
      )
    );
  });

  it("saves the name used in event materials", async () => {
    renderApp("/presentations?tab=details");
    await screen.findByLabelText("Display name");
    type("Display name", "Alex on Stage");
    await press("Save");

    await waitFor(() =>
      expect(apiMock.patchPresenterMeEvent).toHaveBeenCalledWith(
        expect.objectContaining({
          eventId: "event-1",
          body: { programDisplayName: "Alex on Stage" }
        })
      )
    );
  });

  it("takes a new user on to Settings after their first save", async () => {
    const answered = await apiMock.getMe();
    await signInAs([grant("presenter")], { dietaryRestrictions: undefined });
    renderApp("/");
    await heading("Profile");
    fireEvent.click(screen.getByRole("checkbox", { name: "None" }));
    apiMock.getMe.mockResolvedValue(answered);
    await press("Save Profile");

    await heading("Settings");
    expect(screen.getByText(/Nothing here is required/)).toBeInTheDocument();
  });

  it("opens the RSVP page from its task and saves the answers", async () => {
    renderApp("/presentations?tab=event");
    fireEvent.click(await screen.findByRole("link", { name: "RSVP" }));
    await heading("RSVP");
    fireEvent.click(await screen.findByRole("radio", { name: "Maybe" }));
    type("Note for organizers about rehearsal 1", "Arriving late");
    await press("Save");

    await waitFor(() =>
      expect(apiMock.putMyRsvp).toHaveBeenCalledWith(
        expect.objectContaining({
          eventId: "event-1",
          body: {
            rsvpBySession: { "session-1": "maybe" },
            rsvpNotesBySession: { "session-1": "Arriving late" }
          }
        })
      )
    );
  });

  it("saves an uploaded headshot at once", async () => {
    renderApp("/presentations?tab=details");
    const file = new File(["photo"], "me.jpg", { type: "image/jpeg" });
    fireEvent.change(await screen.findByLabelText("Upload Headshot"), {
      target: { files: [file] }
    });

    expect(await screen.findByText("Headshot saved")).toBeInTheDocument();
    expect(apiMock.patchPresenterMeEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        body: { headshotUrl: "https://uploads.example.org/headshot.jpg" }
      })
    );
  });

  it("counts open tasks on the navigation, and again once something changes", async () => {
    apiMock.getMyTaskCount.mockResolvedValue({ ok: true, count: 3 });
    renderApp("/presentations");
    expect(await screen.findByRole("link", { name: "Tasks 3 open" })).toBeInTheDocument();

    apiMock.getMyTaskCount.mockResolvedValue({ ok: true, count: 2 });
    window.dispatchEvent(new Event(apiMock.DATA_CHANGED_EVENT));

    expect(await screen.findByRole("link", { name: "Tasks 2 open" })).toBeInTheDocument();
  });

  it("says so when there is nothing to present", async () => {
    apiMock.listPresenterMeEvents.mockResolvedValue({ ok: true, events: [] });
    renderApp("/presentations");

    expect(await screen.findByText(/aren't presenting at any events/)).toBeInTheDocument();
  });
});
