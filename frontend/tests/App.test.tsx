import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { Hub } from "aws-amplify/utils";
import { beforeEach, describe, expect, it, vi } from "vitest";

const authMocks = vi.hoisted(() => ({
  loginWithPassword: vi.fn(async () => ({ nextStep: { kind: "done" } })),
  loginWithEmailOtp: vi.fn(async () => ({ nextStep: { kind: "email_code_required" } })),
  confirmEmailOtp: vi.fn(async () => ({ nextStep: { kind: "done" } })),
  requestPasswordReset: vi.fn(async () => ({
    nextStep: { resetPasswordStep: "CONFIRM_RESET_PASSWORD_WITH_CODE" }
  })),
  confirmPasswordReset: vi.fn(async () => undefined),
  changePassword: vi.fn(async () => undefined),
  completeNewPassword: vi.fn(async () => ({ nextStep: { kind: "done" } })),
  logout: vi.fn(async () => undefined),
  getSessionIdentity: vi.fn(async () => ({
    username: "organizer@example.org",
    roles: ["organizer"],
    token: "token-123"
  }))
}));

const apiMocks = vi.hoisted(() => ({
  getMe: vi.fn(async () => ({
    ok: true,
    user: {
      userId: "user-1",
      displayName: "Alex Organizer",
      email: "organizer@example.org",
      pronouns: "they/them",
      status: "active",
      createdAt: "2026-01-01T00:00:00.000Z",
      createdBy: "system",
      updatedAt: "2026-01-01T00:00:00.000Z",
      slackUserId: "U123"
    },
    grants: [
      {
        grantId: "org:organizer",
        userId: "user-1",
        kind: "org",
        role: "organizer",
        grantedAt: "2026-01-01T00:00:00.000Z",
        grantedBy: "system"
      }
    ]
  })),
  listEvents: vi.fn(async () => ({
    ok: true,
    events: [
      {
        eventId: "event-1",
        slug: "v42",
        name: "PechaKucha Night Vol. 42",
        isVolume: true,
        volumeNumber: 42,
        date: "2026-09-01T00:00:00.000Z",
        venueName: "The Grey Eagle",
        status: "planned",
        createdAt: "2026-01-01T00:00:00.000Z",
        createdBy: "user-1",
        updatedAt: "2026-01-01T00:00:00.000Z"
      }
    ]
  })),
  getEventDashboard: vi.fn(async () => ({
    ok: true,
    dashboard: {
      event: {
        eventId: "event-1",
        slug: "v42",
        name: "PechaKucha Night Vol. 42",
        isVolume: true,
        volumeNumber: 42,
        date: "2026-09-01T00:00:00.000Z",
        venueName: "The Grey Eagle",
        status: "planned",
        createdAt: "2026-01-01T00:00:00.000Z",
        createdBy: "user-1",
        updatedAt: "2026-01-01T00:00:00.000Z"
      },
      sessions: [
        {
          sessionId: "session-1",
          eventId: "event-1",
          kind: "rehearsal_1",
          date: "2026-08-20T18:00:00.000Z",
          presenterRsvpDeadline: "2026-08-15T00:00:00.000Z",
          createdAt: "2026-01-01T00:00:00.000Z",
          createdBy: "user-1",
          updatedAt: "2026-01-01T00:00:00.000Z"
        }
      ],
      presenters: [
        {
          eventId: "event-1",
          userId: "presenter-1",
          pipelineStatus: "confirmed",
          includeInProgram: true,
          orderIndex: "001",
          dietaryRestrictions: "Vegetarian",
          rsvpBySession: { "session-1": "yes" },
          bioSubmittedAt: "2026-08-01T00:00:00.000Z",
          photoSubmittedAt: "2026-08-02T00:00:00.000Z",
          createdAt: "2026-01-01T00:00:00.000Z",
          createdBy: "user-1",
          updatedAt: "2026-01-01T00:00:00.000Z"
        },
        {
          eventId: "event-1",
          userId: "presenter-2",
          pipelineStatus: "confirmed",
          includeInProgram: true,
          orderIndex: "002",
          createdAt: "2026-01-01T00:00:00.000Z",
          createdBy: "user-1",
          updatedAt: "2026-01-01T00:00:00.000Z"
        }
      ],
      tasks: [
        {
          taskId: "task-1",
          eventId: "event-1",
          title: "Set rehearsal dates",
          assigneeIds: [],
          eligibleRoles: ["organizer"],
          assignmentMode: "assigned",
          reminderPolicy: "default",
          status: "open",
          visibility: "eligible_and_organizers",
          verificationKind: "self_attest",
          createdAt: "2026-01-01T00:00:00.000Z",
          createdBy: "user-1",
          updatedAt: "2026-01-01T00:00:00.000Z"
        }
      ],
      presenterCounts: { confirmed: 1 },
      taskCounts: { open: 1 }
    }
  })),
  listExpenses: vi.fn(async () => ({
    ok: true,
    expenses: [
      {
        expenseId: "expense-existing",
        eventId: "event-1",
        paidByUserId: "user-1",
        merchant: "Print Shop",
        amountCents: 12500,
        currency: "USD",
        status: "submitted",
        receiptAssetUrl:
          "s3-private://private/presenter-assets/event-1/user-1/receipt/123-receipt.pdf",
        occurredAt: "2026-07-01T00:00:00.000Z",
        transfers: [],
        createdAt: "2026-07-01T00:00:00.000Z",
        createdBy: "user-1",
        updatedAt: "2026-07-01T00:00:00.000Z"
      }
    ]
  })),
  fetchExpenseExport: vi.fn(async () => ({
    blob: new Blob(["expenseId"], { type: "text/csv" }),
    fileName: "expenses-2026-07-11.csv"
  })),
  PRIVATE_ASSET_SCHEME: "s3-private://",
  isPrivateAssetValue: (value: string | undefined) =>
    typeof value === "string" && value.startsWith("s3-private://"),
  resolveAsset: vi.fn(async () => ({
    ok: true,
    url: "https://signed.example.org/download",
    expiresInSeconds: 900
  })),
  createExpense: vi.fn(async () => ({
    ok: true,
    expense: {
      expenseId: "expense-1",
      amountCents: 1250,
      currency: "USD",
      status: "submitted",
      occurredAt: "2026-08-01T00:00:00.000Z",
      transfers: [],
      createdAt: "2026-08-01T00:00:00.000Z",
      createdBy: "user-1",
      updatedAt: "2026-08-01T00:00:00.000Z"
    }
  })),
  patchExpense: vi.fn(async () => ({
    ok: true,
    expense: {
      expenseId: "expense-1",
      amountCents: 1250,
      currency: "USD",
      status: "paid",
      occurredAt: "2026-08-01T00:00:00.000Z",
      transfers: [],
      createdAt: "2026-08-01T00:00:00.000Z",
      createdBy: "user-1",
      updatedAt: "2026-08-02T00:00:00.000Z"
    }
  })),
  listPresenterMeEvents: vi.fn(async () => ({
    ok: true,
    events: [
      {
        event: {
          eventId: "event-1",
          slug: "v42",
          name: "PechaKucha Night Vol. 42",
          isVolume: true,
          volumeNumber: 42,
          date: "2026-09-01T00:00:00.000Z",
          venueName: "The Grey Eagle",
          doorsTime: "18:00",
          eventStartTime: "19:30",
          status: "planned",
          createdAt: "2026-01-01T00:00:00.000Z",
          createdBy: "user-1",
          updatedAt: "2026-01-01T00:00:00.000Z",
          sessions: [
            {
              sessionId: "session-1",
              eventId: "event-1",
              kind: "rehearsal_1",
              date: "2026-08-20T18:00:00.000Z",
              presenterRsvpDeadline: "2026-08-15T00:00:00.000Z",
              createdAt: "2026-01-01T00:00:00.000Z",
              createdBy: "user-1",
              updatedAt: "2026-01-01T00:00:00.000Z"
            }
          ],
          tasks: [
            {
              taskId: "task-presenter-1",
              eventId: "event-1",
              title: "RSVP to rehearsals",
              description: "Update your rehearsal attendance status for this event.",
              assigneeIds: ["user-1"],
              eligibleRoles: ["presenter"],
              assignmentMode: "assigned",
              reminderPolicy: "default",
              status: "open",
              visibility: "subject_and_organizers",
              verificationKind: "self_attest",
              targetAnchor: "rsvp",
              createdAt: "2026-01-01T00:00:00.000Z",
              createdBy: "user-1",
              updatedAt: "2026-01-01T00:00:00.000Z"
            }
          ]
        },
        presenter: {
          eventId: "event-1",
          userId: "user-1",
          pipelineStatus: "confirmed",
          includeInProgram: true,
          programDisplayName: "Alex Organizer",
          preferredPronouns: "they/them",
          bio: "Existing presenter bio",
          headshotUrl: "https://example.org/headshot.jpg",
          socialLinks: { instagram: "alexpkn" },
          oneDriveTemplateUrl: "https://example.org/template",
          presentationUploadUrl: "https://example.org/upload",
          dietaryRestrictions: "Vegetarian",
          rsvpBySession: { "session-1": "yes" },
          mailingListPreferences: {
            general: false,
            presenterAlumni: false
          },
          bioSubmittedAt: "2026-08-01T00:00:00.000Z",
          photoSubmittedAt: "2026-08-02T00:00:00.000Z",
          createdAt: "2026-01-01T00:00:00.000Z",
          createdBy: "user-1",
          updatedAt: "2026-01-01T00:00:00.000Z"
        }
      }
    ]
  })),
  createEvent: vi.fn(async () => ({ ok: true })),
  createEventTask: vi.fn(async () => ({ ok: true })),
  createPresenter: vi.fn(async () => ({ ok: true })),
  patchPresenter: vi.fn(async () => ({ ok: true })),
  patchMe: vi.fn(async () => ({ ok: true })),
  invitePresenter: vi.fn(async () => ({ ok: true, invitationSent: true, groups: ["presenter"] })),
  patchPresenterMeEvent: vi.fn(async () => ({ ok: true, user: {}, presenter: {} })),
  createPresenterAssetUpload: vi.fn(async () => ({
    assetKind: "headshot",
    assetKey: "presenter-assets/event-1/user-1/headshot.jpg",
    assetUrl: "https://uploads.example.org/headshot.jpg",
    uploadUrl: "https://uploads.example.org/presigned",
    headers: { "content-type": "image/jpeg" }
  })),
  patchTask: vi.fn(async () => ({ ok: true })),
  listUsers: vi.fn(async () => ({
    ok: true,
    organizerIds: ["user-1"],
    users: [
      { userId: "user-1", displayName: "Alex Organizer", status: "active" },
      { userId: "presenter-1", displayName: "Pat Presenter", status: "active" }
    ]
  })),
  createUser: vi.fn(async () => ({ ok: true })),
  getUser: vi.fn(async () => ({ ok: true, user: null, grants: [] })),
  getUserAccount: vi.fn(async () => ({
    ok: true,
    user: null,
    accountExists: false,
    groups: []
  })),
  issueGrant: vi.fn(async () => ({ ok: true })),
  revokeGrant: vi.fn(async () => ({ ok: true })),
  inviteUser: vi.fn(async () => ({ ok: true, invitationSent: true, groups: [] })),
  resetUserPassword: vi.fn(async () => ({
    ok: true,
    passwordResetSent: true,
    accountExists: true,
    groups: []
  })),
  disableUserAccount: vi.fn(async () => ({
    ok: true,
    accountUpdated: true,
    accountExists: true,
    enabled: false,
    groups: []
  })),
  enableUserAccount: vi.fn(async () => ({
    ok: true,
    accountUpdated: true,
    accountExists: true,
    enabled: true,
    groups: []
  })),
  listUserComments: vi.fn(async () => ({ ok: true, comments: [] })),
  addUserComment: vi.fn(async () => ({ ok: true })),
  listSessions: vi.fn(async () => ({ ok: true, sessions: [] })),
  createSession: vi.fn(async () => ({ ok: true })),
  patchSession: vi.fn(async () => ({ ok: true })),
  listAudit: vi.fn(async () => ({ ok: true, entries: [] })),
  claimTask: vi.fn(async () => ({ ok: true })),
  completeTask: vi.fn(async () => ({ ok: true })),
  dismissTask: vi.fn(async () => ({ ok: true })),
  reorderPresenters: vi.fn(async () => ({ ok: true, presenters: [] })),
  provisionPresenterTemplate: vi.fn(async () => ({
    ok: true,
    notificationQueued: true,
    presenter: {
      eventId: "event-1",
      userId: "presenter-1",
      pipelineStatus: "confirmed",
      includeInProgram: true,
      oneDriveTemplateUrl: "https://1drv.ms/share/abc",
      oneDriveTemplateFileName: "PechaKucha-v42-Pat.pptx",
      oneDriveTemplateProvisionedAt: "2026-07-11T00:00:00.000Z",
      oneDriveTemplateNotifiedAt: "2026-07-11T00:00:00.000Z",
      createdAt: "2026-01-01T00:00:00.000Z",
      createdBy: "user-1",
      updatedAt: "2026-07-11T00:00:00.000Z"
    }
  })),
  patchEvent: vi.fn(async () => ({ ok: true, event: {} })),
  listSponsors: vi.fn(async () => ({
    ok: true,
    sponsors: [
      {
        sponsorId: "sponsor-1",
        name: "Grey Eagle",
        tier: "venue",
        active: true,
        createdAt: "2026-01-01T00:00:00.000Z",
        createdBy: "user-1",
        updatedAt: "2026-01-01T00:00:00.000Z"
      }
    ]
  })),
  createSponsor: vi.fn(async () => ({ ok: true, sponsor: { sponsorId: "sponsor-2" } })),
  patchSponsor: vi.fn(async () => ({ ok: true, sponsor: { sponsorId: "sponsor-1" } })),
  deleteSponsor: vi.fn(async () => ({ ok: true })),
  listSitePages: vi.fn(async () => ({
    ok: true,
    pages: [
      {
        pageId: "what-is-pechakucha",
        title: "What is PechaKucha?",
        bodyHtml: "<p>20x20</p>",
        published: true,
        createdAt: "2026-01-01T00:00:00.000Z",
        createdBy: "user-1",
        updatedAt: "2026-01-01T00:00:00.000Z"
      }
    ]
  })),
  putSitePage: vi.fn(async () => ({ ok: true, page: { pageId: "attend" } })),
  syncPresenterMailchimp: vi.fn(async () => ({
    ok: true,
    configured: true,
    presenter: {
      eventId: "event-1",
      userId: "presenter-1",
      pipelineStatus: "confirmed",
      includeInProgram: true,
      mailingListPreferences: { general: true, syncedAt: "2026-07-11T00:00:00.000Z" },
      createdAt: "2026-01-01T00:00:00.000Z",
      createdBy: "system",
      updatedAt: "2026-01-01T00:00:00.000Z"
    }
  })),
  getRehearsalSummaries: vi.fn(async () => ({
    ok: true,
    summaries: [
      {
        sessionId: "session-1",
        eventId: "event-1",
        kind: "rehearsal_1",
        date: "2026-08-20T18:00:00.000Z",
        counts: { yes: 1, maybe: 0, no: 0, pending: 2 },
        dietary: ["Pat Presenter: Vegan"],
        message:
          "Rehearsal summary: Vol 42 / rehearsal_1\nWhen: 2026-08-20T18:00:00.000Z\nRSVP: yes 1, maybe 0, no 0, pending 2\nDietary: Pat Presenter: Vegan"
      }
    ]
  })),
  queueRehearsalSummaries: vi.fn(async () => ({
    ok: true,
    processedSessionCount: 1,
    queuedNotificationCount: 2
  })),
  linkSlack: vi.fn(async () => ({ ok: true, verified: false, user: { slackUserId: "U123" } })),
  linkSlackByEmail: vi.fn(async () => ({
    ok: true,
    verified: true,
    user: { slackUserId: "UALICE1" },
    slackProfile: { slackUserId: "UALICE1", displayName: "Alice" }
  })),
  unlinkSlack: vi.fn(async () => ({ ok: true }))
}));

vi.mock("../src/lib/amplify", () => ({
  configureAmplify: vi.fn()
}));

vi.mock("../src/lib/config", () => ({
  getConfig: () => ({
    appApiUrl: "https://app-api.example.org",
    appWsUrl: "",
    userPoolId: "pool",
    appClientId: "client",
    region: "us-east-2"
  })
}));

vi.mock("../src/lib/auth", () => authMocks);
vi.mock("../src/lib/api", () => apiMocks);

import { App } from "../src/App";

describe("frontend app", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    authMocks.getSessionIdentity.mockRejectedValueOnce(new Error("No active session"));
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => ({
        ok: true,
        status: 200,
        text: async () => "",
        json: async () => ({})
      }))
    );
  });

  it("restores an existing session instead of showing the sign-in form", async () => {
    authMocks.getSessionIdentity.mockReset();
    authMocks.getSessionIdentity.mockResolvedValue({
      username: "organizer@example.org",
      roles: ["organizer"],
      token: "token-123"
    });

    render(<App />);

    expect(await screen.findByRole("button", { name: "Sign Out" })).toBeInTheDocument();
    await waitFor(() => expect(apiMocks.getMe).toHaveBeenCalled());
    expect(screen.queryByRole("button", { name: "Sign In" })).not.toBeInTheDocument();
  });

  it("signs out when the session can no longer be refreshed", async () => {
    render(<App />);
    fireEvent.click(await screen.findByRole("button", { name: /sign in/i }));
    await screen.findByRole("button", { name: "Sign Out" });
    const failRefresh = (name: string) =>
      act(() => {
        Hub.dispatch("auth", {
          event: "tokenRefresh_failure",
          data: { error: Object.assign(new Error(name), { name }) }
        });
      });

    failRefresh("NetworkError");
    expect(screen.getByRole("button", { name: "Sign Out" })).toBeInTheDocument();

    failRefresh("NotAuthorizedException");
    expect(await screen.findByRole("button", { name: "Sign In" })).toBeInTheDocument();
    expect(screen.getByText("Your session expired; sign in again")).toBeInTheDocument();
  });

  it("renders the new product shell", () => {
    render(<App />);
    expect(screen.getByText(/PechaKucha Night Operations/i)).toBeInTheDocument();
    expect(
      screen.getByText(/Use Cognito to access organizer and presenter workflows/i)
    ).toBeInTheDocument();
  });

  it("loads organizer dashboard after sign in", async () => {
    render(<App />);

    fireEvent.click(await screen.findByRole("button", { name: /sign in/i }));

    const dashboardHeading = await screen.findByRole("heading", { name: /Organizer Dashboard/i });
    const dashboardSection = dashboardHeading.closest("section");

    expect(dashboardSection).not.toBeNull();

    expect(apiMocks.getMe).toHaveBeenCalled();
    expect(apiMocks.listEvents).toHaveBeenCalled();
    expect(apiMocks.getEventDashboard).toHaveBeenCalled();
    expect(
      within(dashboardSection as HTMLElement).getByText(/PechaKucha Night Vol. 42/i)
    ).toBeInTheDocument();
    expect(
      within(dashboardSection as HTMLElement).getByText(/Set rehearsal dates/i)
    ).toBeInTheDocument();
  });

  it("shows each presenter's own tasks in their roster row", async () => {
    const response = await apiMocks.getEventDashboard();
    const task = {
      ...response.dashboard.tasks[0]!,
      title: "Submit your bio",
      subjectUserId: "presenter-1"
    };
    apiMocks.getEventDashboard.mockResolvedValueOnce({
      ...response,
      dashboard: { ...response.dashboard, tasks: [task] }
    });
    render(<App />);
    fireEvent.click(await screen.findByRole("button", { name: /sign in/i }));
    await screen.findByRole("heading", { name: /Organizer Dashboard/i });
    const rowsFor = (name: string) =>
      screen.getAllByRole("cell", { name }).map((cell) => cell.closest("tr")!);
    const hasTask = (row: HTMLElement) => within(row).queryByText("Submit your bio") !== null;

    expect(rowsFor("Pat Presenter").some(hasTask)).toBe(true);
    expect(rowsFor("presenter-2").some(hasTask)).toBe(false);
  });

  it("submits a new event from the organizer form", async () => {
    render(<App />);

    fireEvent.click(await screen.findByRole("button", { name: /sign in/i }));

    const eventsHeading = await screen.findByRole("heading", { name: /^Events$/i });
    const eventsSection = eventsHeading.closest("section");

    expect(eventsSection).not.toBeNull();

    const scoped = within(eventsSection as HTMLElement);

    fireEvent.change(scoped.getByLabelText(/^Slug$/i), { target: { value: "v43" } });
    fireEvent.change(scoped.getByLabelText(/^Date$/i), {
      target: { value: "2026-10-01T00:00:00.000Z" }
    });
    fireEvent.change(scoped.getByLabelText(/^Venue$/i), { target: { value: "Eulogy" } });
    fireEvent.click(scoped.getByRole("button", { name: /create event/i }));

    await waitFor(() => {
      expect(apiMocks.createEvent).toHaveBeenCalledWith(
        expect.objectContaining({
          body: expect.objectContaining({ slug: "v43", venueName: "Eulogy" })
        })
      );
    });
  });

  it("creates an organizer task with an assignee", async () => {
    render(<App />);

    fireEvent.click(await screen.findByRole("button", { name: /sign in/i }));

    await screen.findByRole("heading", { name: /Organizer Dashboard/i });

    fireEvent.change(screen.getByLabelText(/^Title$/i), { target: { value: "Book food truck" } });
    fireEvent.change(screen.getByLabelText(/^Assignee$/i), { target: { value: "user-1" } });
    fireEvent.click(screen.getByRole("button", { name: /create task/i }));

    await waitFor(() => {
      expect(apiMocks.createEventTask).toHaveBeenCalledWith(
        expect.objectContaining({
          body: expect.objectContaining({
            title: "Book food truck",
            assigneeIds: ["user-1"],
            assignmentMode: "assigned"
          })
        })
      );
    });
  });

  it("submits the sign-in form from the password field", async () => {
    render(<App />);

    const password = await screen.findByLabelText("Password");
    fireEvent.submit(password.closest("form")!);

    await waitFor(() => expect(authMocks.loginWithPassword).toHaveBeenCalledTimes(1));
    expect(authMocks.loginWithEmailOtp).not.toHaveBeenCalled();
  });

  it("saves the display name and phone from my profile", async () => {
    render(<App />);

    fireEvent.click(await screen.findByRole("button", { name: /sign in/i }));
    const save = await screen.findByRole("button", { name: "Save Profile" });
    const profile = within(save.closest("section")!);
    fireEvent.change(profile.getByLabelText("Display Name"), { target: { value: "Alex O" } });
    fireEvent.change(profile.getByLabelText("Phone"), { target: { value: "+18285550123" } });
    fireEvent.click(save);

    await waitFor(() =>
      expect(apiMocks.patchMe).toHaveBeenCalledWith(
        expect.objectContaining({
          body: { displayName: "Alex O", phone: "+18285550123" }
        })
      )
    );
    expect(screen.getByLabelText(/SMS reminders/)).toBeDisabled();
  });

  it("supports email-code sign in", async () => {
    render(<App />);

    fireEvent.click(await screen.findByRole("button", { name: /email me a code/i }));

    expect(await screen.findByLabelText(/email code/i)).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText(/email code/i), { target: { value: "123456" } });
    fireEvent.click(screen.getByRole("button", { name: /confirm code/i }));

    await waitFor(() => {
      expect(authMocks.loginWithEmailOtp).toHaveBeenCalledWith({
        username: "organizer@example.org"
      });
      expect(authMocks.confirmEmailOtp).toHaveBeenCalledWith({ code: "123456" });
      expect(apiMocks.getMe).toHaveBeenCalled();
    });
  });

  it("opens keyboard shortcuts with question mark", async () => {
    render(<App />);

    fireEvent.keyDown(window, { key: "?" });

    expect(await screen.findByRole("dialog", { name: /keyboard shortcuts/i })).toBeInTheDocument();
    expect(screen.getByText(/g then p/i)).toBeInTheDocument();
    expect(screen.getByText(/\[ \/ \]/i)).toBeInTheDocument();
  });

  it("saves notification preferences from my profile", async () => {
    const me = await apiMocks.getMe();
    apiMocks.getMe.mockResolvedValueOnce({
      ...me,
      user: { ...me.user, phoneConfirmedAt: "2026-01-01T00:00:00.000Z" }
    } as typeof me);
    render(<App />);

    fireEvent.click(await screen.findByRole("button", { name: /sign in/i }));

    await screen.findByRole("heading", { name: /My Profile/i });

    fireEvent.click(screen.getByLabelText(/SMS reminders/i));
    fireEvent.click(screen.getByRole("button", { name: /save notification preferences/i }));

    await waitFor(() => {
      expect(apiMocks.patchMe).toHaveBeenCalledWith(
        expect.objectContaining({
          body: expect.objectContaining({
            notificationPreferences: {
              channels: expect.objectContaining({ sms: false })
            }
          })
        })
      );
    });
  });

  it("hides Slack reminders for non-organizers and omits the Slack channel on save", async () => {
    apiMocks.getMe.mockResolvedValueOnce({
      ok: true,
      user: {
        userId: "user-1",
        displayName: "Pat Presenter",
        email: "presenter@example.org",
        status: "active",
        createdAt: "2026-01-01T00:00:00.000Z",
        createdBy: "system",
        updatedAt: "2026-01-01T00:00:00.000Z"
      },
      grants: [
        {
          grantId: "event:event-1:presenter",
          userId: "user-1",
          kind: "event",
          eventId: "event-1",
          role: "presenter",
          grantedAt: "2026-01-01T00:00:00.000Z",
          grantedBy: "system"
        }
      ]
    } as any);

    render(<App />);

    fireEvent.click(await screen.findByRole("button", { name: /sign in/i }));

    await screen.findByRole("heading", { name: /My Profile/i });

    expect(screen.queryByLabelText(/Slack reminders/i)).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /save notification preferences/i }));

    await waitFor(() => {
      expect(apiMocks.patchMe).toHaveBeenCalledWith(
        expect.objectContaining({
          body: {
            notificationPreferences: {
              channels: {
                email: true,
                sms: true
              }
            }
          }
        })
      );
    });
  });

  it("lets organizers link Slack using a mention", async () => {
    render(<App />);

    fireEvent.click(await screen.findByRole("button", { name: /sign in/i }));

    const profileHeading = await screen.findByRole("heading", { name: /My Profile/i });
    const profileSection = profileHeading.closest("section");
    expect(profileSection).not.toBeNull();
    const scoped = within(profileSection as HTMLElement);

    fireEvent.change(scoped.getByLabelText(/Slack Member ID or Mention/i), {
      target: { value: "<@U123ABC|alex>" }
    });
    fireEvent.click(scoped.getByRole("button", { name: /^Link Slack$/i }));

    await waitFor(() => {
      expect(apiMocks.linkSlack).toHaveBeenCalledWith(
        expect.objectContaining({ slackUserId: "<@U123ABC|alex>" })
      );
    });
  });

  it("lets organizers link Slack via workspace email lookup", async () => {
    render(<App />);

    fireEvent.click(await screen.findByRole("button", { name: /sign in/i }));

    const profileHeading = await screen.findByRole("heading", { name: /My Profile/i });
    const profileSection = profileHeading.closest("section");
    expect(profileSection).not.toBeNull();
    const scoped = within(profileSection as HTMLElement);

    fireEvent.click(scoped.getByRole("button", { name: /Find My Slack by Email/i }));

    await waitFor(() => {
      expect(apiMocks.linkSlackByEmail).toHaveBeenCalled();
    });
    expect(await screen.findByText(/linked via workspace email lookup/i)).toBeInTheDocument();
  });

  it("includes presenter RSVP due date in organizer session updates", async () => {
    render(<App />);

    fireEvent.click(await screen.findByRole("button", { name: /sign in/i }));

    await screen.findByRole("heading", { name: /Organizer Dashboard/i });
    const sessionFormHeading = screen.getByRole("heading", { name: /Add Session/i });
    const sessionForm = sessionFormHeading.closest("form");

    expect(sessionForm).not.toBeNull();
    const scoped = within(sessionForm as HTMLElement);

    fireEvent.change(scoped.getByLabelText(/^Date$/i), {
      target: { value: "2026-08-20T18:00:00.000Z" }
    });
    fireEvent.change(scoped.getByLabelText(/Presenter RSVP Task Due Date/i), {
      target: { value: "2026-08-15T17:00:00.000Z" }
    });
    fireEvent.click(scoped.getByRole("button", { name: /create session/i }));

    await waitFor(() => {
      expect(apiMocks.createSession).toHaveBeenCalledWith(
        expect.objectContaining({
          body: expect.objectContaining({
            presenterRsvpDeadline: "2026-08-15T17:00:00.000Z"
          })
        })
      );
    });
  });

  it("lets organizers update presenter rehearsal RSVP in logistics view", async () => {
    render(<App />);

    fireEvent.click(await screen.findByRole("button", { name: /sign in/i }));

    const logisticsHeading = await screen.findByRole("heading", { name: /Rehearsal Logistics/i });
    const logisticsSection = logisticsHeading.closest("section");

    expect(logisticsSection).not.toBeNull();

    fireEvent.change(within(logisticsSection as HTMLElement).getByDisplayValue("yes"), {
      target: { value: "no" }
    });

    await waitFor(() => {
      expect(apiMocks.patchPresenter).toHaveBeenCalledWith(
        expect.objectContaining({
          userId: "presenter-1",
          body: expect.objectContaining({
            rsvpBySession: { "session-1": "no" }
          })
        })
      );
    });
  });

  it("previews and queues rehearsal Slack summaries from logistics view", async () => {
    render(<App />);

    fireEvent.click(await screen.findByRole("button", { name: /sign in/i }));

    const logisticsHeading = await screen.findByRole("heading", { name: /Rehearsal Logistics/i });
    const logisticsSection = logisticsHeading.closest("section");
    expect(logisticsSection).not.toBeNull();
    const scoped = within(logisticsSection as HTMLElement);

    fireEvent.click(scoped.getByRole("button", { name: /Preview Rehearsal Summaries/i }));

    await waitFor(() => {
      expect(apiMocks.getRehearsalSummaries).toHaveBeenCalledWith(
        expect.objectContaining({ eventId: "event-1" })
      );
    });
    expect(await scoped.findByText(/Pat Presenter: Vegan/i)).toBeInTheDocument();

    fireEvent.click(scoped.getByRole("button", { name: /Queue This Summary to Slack/i }));

    await waitFor(() => {
      expect(apiMocks.queueRehearsalSummaries).toHaveBeenCalledWith(
        expect.objectContaining({ eventId: "event-1", sessionIds: ["session-1"] })
      );
    });
  });

  it("reorders presenters via drag and drop", async () => {
    render(<App />);

    fireEvent.click(await screen.findByRole("button", { name: /sign in/i }));

    const rowOne = await screen.findByTestId("roster-row-presenter-1");
    const rowTwo = await screen.findByTestId("roster-row-presenter-2");

    fireEvent.dragStart(rowTwo);
    fireEvent.dragOver(rowOne);
    fireEvent.drop(rowOne);

    await waitFor(() => {
      expect(apiMocks.reorderPresenters).toHaveBeenCalledWith(
        expect.objectContaining({
          eventId: "event-1",
          userIds: ["presenter-2", "presenter-1"]
        })
      );
    });
  });

  it("edits presenter program details inline from the roster", async () => {
    render(<App />);

    fireEvent.click(await screen.findByRole("button", { name: /sign in/i }));

    const rosterHeading = await screen.findByRole("heading", { name: /Presenter Roster/i });
    const rosterSection = rosterHeading.closest("section");
    expect(rosterSection).not.toBeNull();
    const scoped = within(rosterSection as HTMLElement);

    fireEvent.click(scoped.getAllByRole("button", { name: /^Details$/i })[0]!);

    fireEvent.change(await scoped.findByLabelText(/Program Display Name/i), {
      target: { value: "Pat P." }
    });
    fireEvent.change(scoped.getByLabelText(/Emcee Notes/i), {
      target: { value: "Pronounces it PAY-cha" }
    });
    fireEvent.click(scoped.getByRole("button", { name: /save details/i }));

    await waitFor(() => {
      expect(apiMocks.patchPresenter).toHaveBeenCalledWith(
        expect.objectContaining({
          eventId: "event-1",
          userId: "presenter-1",
          body: expect.objectContaining({
            programDisplayName: "Pat P.",
            emceeNotes: "Pronounces it PAY-cha",
            includeInProgram: true
          })
        })
      );
    });
  });

  it("provisions a OneDrive PowerPoint template for a presenter", async () => {
    render(<App />);

    fireEvent.click(await screen.findByRole("button", { name: /sign in/i }));

    const rosterHeading = await screen.findByRole("heading", { name: /Presenter Roster/i });
    const rosterSection = rosterHeading.closest("section");
    expect(rosterSection).not.toBeNull();
    const scoped = within(rosterSection as HTMLElement);

    fireEvent.click(scoped.getAllByRole("button", { name: /Create PPT Template/i })[0]!);

    await waitFor(() => {
      expect(apiMocks.provisionPresenterTemplate).toHaveBeenCalledWith(
        expect.objectContaining({ eventId: "event-1", userId: "presenter-1" })
      );
    });
    expect(await screen.findByText(/template created and presenter notified/i)).toBeInTheDocument();
  });

  it("manages public site sponsors and pages", async () => {
    render(<App />);

    fireEvent.click(await screen.findByRole("button", { name: /sign in/i }));

    const siteHeading = await screen.findByRole("heading", { name: /Public Site Content/i });
    const siteSection = siteHeading.closest("section");
    expect(siteSection).not.toBeNull();
    const scoped = within(siteSection as HTMLElement);

    fireEvent.change(scoped.getByLabelText(/Sponsor Name/i), {
      target: { value: "New Sponsor Co" }
    });
    fireEvent.click(scoped.getByRole("button", { name: /add sponsor/i }));

    await waitFor(() => {
      expect(apiMocks.createSponsor).toHaveBeenCalledWith(
        expect.objectContaining({ body: expect.objectContaining({ name: "New Sponsor Co" }) })
      );
    });

    fireEvent.change(scoped.getByLabelText(/^Page$/i), { target: { value: "attend" } });
    fireEvent.change(scoped.getByLabelText(/Page Title/i), { target: { value: "Attend PKN" } });
    fireEvent.change(scoped.getByLabelText(/Body HTML/i), {
      target: { value: "<p>Get tickets early.</p>" }
    });
    fireEvent.click(scoped.getByLabelText(/Published/i));
    fireEvent.click(scoped.getByRole("button", { name: /save page/i }));

    await waitFor(() => {
      expect(apiMocks.putSitePage).toHaveBeenCalledWith(
        expect.objectContaining({
          pageId: "attend",
          body: expect.objectContaining({
            title: "Attend PKN",
            bodyHtml: "<p>Get tickets early.</p>",
            published: true
          })
        })
      );
    });
  });

  it("publishes the event program to the public site", async () => {
    render(<App />);

    fireEvent.click(await screen.findByRole("button", { name: /sign in/i }));

    const programHeading = await screen.findByRole("heading", { name: /Public Program/i });
    const programSection = programHeading.closest("section");
    expect(programSection).not.toBeNull();
    const scoped = within(programSection as HTMLElement);

    fireEvent.change(scoped.getByLabelText(/Public Description/i), {
      target: { value: "Nine speakers, one night" }
    });
    fireEvent.click(scoped.getByRole("button", { name: /save program details/i }));

    await waitFor(() => {
      expect(apiMocks.patchEvent).toHaveBeenCalledWith(
        expect.objectContaining({
          eventId: "event-1",
          body: expect.objectContaining({ publicDescription: "Nine speakers, one night" })
        })
      );
    });

    fireEvent.click(scoped.getByRole("button", { name: /publish program/i }));

    await waitFor(() => {
      expect(apiMocks.patchEvent).toHaveBeenCalledWith(
        expect.objectContaining({
          eventId: "event-1",
          body: { programPublished: true }
        })
      );
    });
  });

  it("starts password setup/reset from the shared sign-in flow", async () => {
    render(<App />);

    fireEvent.click(await screen.findByRole("button", { name: /create or reset password/i }));

    const savePasswordButton = await screen.findByRole("button", { name: /save password/i });
    expect(savePasswordButton).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText(/email code/i), { target: { value: "654321" } });
    fireEvent.change(screen.getByLabelText(/^New Password$/i), {
      target: { value: "StrongPass123" }
    });
    fireEvent.click(savePasswordButton);

    await waitFor(() => {
      expect(authMocks.requestPasswordReset).toHaveBeenCalledWith({
        username: "organizer@example.org"
      });
      expect(authMocks.confirmPasswordReset).toHaveBeenCalledWith({
        username: "organizer@example.org",
        code: "654321",
        password: "StrongPass123"
      });
    });
  });

  it("submits richer presenter event info and RSVP state", async () => {
    apiMocks.getMe.mockResolvedValueOnce({
      ok: true,
      user: {
        userId: "user-1",
        displayName: "Alex Organizer",
        email: "organizer@example.org",
        pronouns: "they/them",
        status: "active",
        createdAt: "2026-01-01T00:00:00.000Z",
        createdBy: "system",
        updatedAt: "2026-01-01T00:00:00.000Z",
        slackUserId: "U123"
      },
      grants: [
        {
          grantId: "org:organizer",
          userId: "user-1",
          kind: "org",
          role: "organizer",
          grantedAt: "2026-01-01T00:00:00.000Z",
          grantedBy: "system"
        },
        {
          grantId: "event:event-1:presenter",
          userId: "user-1",
          kind: "event",
          eventId: "event-1",
          role: "presenter",
          grantedAt: "2026-01-01T00:00:00.000Z",
          grantedBy: "system"
        }
      ]
    } as any);

    render(<App />);

    fireEvent.click(await screen.findByRole("button", { name: /sign in/i }));

    await screen.findByRole("heading", { name: /Presenter Self-Service/i });
    const rsvpHeading = screen.getByRole("heading", { name: /Rehearsal RSVP/i });
    const rsvpSection = rsvpHeading.closest("section");

    expect(rsvpSection).not.toBeNull();
    expect(within(rsvpSection as HTMLElement).getByText(/RSVP to rehearsals/i)).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText(/Display Name for Event Materials/i), {
      target: { value: "Alex on Stage" }
    });
    fireEvent.change(screen.getByLabelText(/Preferred Pronouns/i), {
      target: { value: "she/they" }
    });
    fireEvent.change(screen.getByLabelText(/Headshot URL/i), {
      target: { value: "https://example.org/new-headshot.jpg" }
    });
    fireEvent.change(screen.getByLabelText(/Alternate Presentation Upload URL/i), {
      target: { value: "https://example.org/deck.pdf" }
    });
    fireEvent.click(screen.getByLabelText(/Join the general mailing list/i));
    fireEvent.change(screen.getByLabelText(/rehearsal 1/i), { target: { value: "maybe" } });
    fireEvent.click(screen.getByRole("button", { name: /save presenter updates/i }));

    await waitFor(() => {
      expect(apiMocks.patchPresenterMeEvent).toHaveBeenCalledWith(
        expect.objectContaining({
          eventId: "event-1",
          body: expect.objectContaining({
            programDisplayName: "Alex on Stage",
            preferredPronouns: "she/they",
            headshotUrl: "https://example.org/new-headshot.jpg",
            externalPresentationUrl: "https://example.org/deck.pdf",
            mailingListPreferences: {
              general: true,
              presenterAlumni: false
            },
            rsvpBySession: { "session-1": "maybe" }
          })
        })
      );
    });
  });

  it("records organizer expenses and reimbursement details", async () => {
    render(<App />);

    fireEvent.click(await screen.findByRole("button", { name: /sign in/i }));

    const expensesHeading = await screen.findByRole("heading", { name: /Expenses/i });
    const expensesSection = expensesHeading.closest("section");
    expect(expensesSection).not.toBeNull();

    const scoped = within(expensesSection as HTMLElement);
    fireEvent.change(scoped.getByLabelText(/Merchant/i), { target: { value: "Staples" } });
    fireEvent.change(scoped.getByLabelText(/^Amount$/i), { target: { value: "42.00" } });
    fireEvent.click(scoped.getByRole("button", { name: /record expense/i }));

    await waitFor(() => {
      expect(apiMocks.createExpense).toHaveBeenCalledWith(
        expect.objectContaining({
          body: expect.objectContaining({ merchant: "Staples", amountCents: 4200 })
        })
      );
    });
  });

  it("reimburses an expense with an inline per-expense form", async () => {
    render(<App />);

    fireEvent.click(await screen.findByRole("button", { name: /sign in/i }));

    const expensesHeading = await screen.findByRole("heading", { name: /Expenses/i });
    const expensesSection = expensesHeading.closest("section");
    expect(expensesSection).not.toBeNull();
    const scoped = within(expensesSection as HTMLElement);

    fireEvent.click(await scoped.findByRole("button", { name: /^Reimburse\.\.\.$/i }));

    fireEvent.change(scoped.getByLabelText(/Reimburse To/i), {
      target: { value: "presenter-1" }
    });
    fireEvent.change(scoped.getByLabelText(/Transfer Amount/i), {
      target: { value: "120.00" }
    });
    fireEvent.change(scoped.getByLabelText(/Transfer Note/i), {
      target: { value: "Paid back by check" }
    });
    fireEvent.click(scoped.getByRole("button", { name: /confirm reimbursement/i }));

    await waitFor(() => {
      expect(apiMocks.patchExpense).toHaveBeenCalledWith(
        expect.objectContaining({
          expenseId: "expense-existing",
          body: expect.objectContaining({
            status: "reimbursed",
            transfer: expect.objectContaining({
              toUserId: "presenter-1",
              amountCents: 12000,
              note: "Paid back by check"
            })
          })
        })
      );
    });
  });

  it("records an expense with its uploaded receipt", async () => {
    render(<App />);
    fireEvent.click(await screen.findByRole("button", { name: /sign in/i }));

    const file = new File(["receipt"], "receipt.pdf", { type: "application/pdf" });
    const upload = await screen.findByLabelText("Upload Receipt");
    fireEvent.change(upload, { target: { files: [file] } });
    await screen.findByText("Receipt attached");
    fireEvent.change(screen.getByLabelText("Amount"), { target: { value: "8.50" } });
    fireEvent.click(screen.getByRole("button", { name: "Record Expense" }));

    await waitFor(() =>
      expect(apiMocks.createExpense).toHaveBeenCalledWith(
        expect.objectContaining({
          body: expect.objectContaining({
            receiptAssetUrl: "https://uploads.example.org/headshot.jpg"
          })
        })
      )
    );
    await waitFor(() => expect(screen.queryByText("Receipt attached")).not.toBeInTheDocument());
  });

  it("opens private receipts through the resolve endpoint", async () => {
    const openSpy = vi.spyOn(window, "open").mockReturnValue(null);
    render(<App />);

    fireEvent.click(await screen.findByRole("button", { name: /sign in/i }));

    const expensesHeading = await screen.findByRole("heading", { name: /Expenses/i });
    const expensesSection = expensesHeading.closest("section");
    expect(expensesSection).not.toBeNull();
    const scoped = within(expensesSection as HTMLElement);

    fireEvent.click(await scoped.findByRole("button", { name: /open receipt/i }));

    await waitFor(() => {
      expect(apiMocks.resolveAsset).toHaveBeenCalledWith(
        expect.objectContaining({
          value: "s3-private://private/presenter-assets/event-1/user-1/receipt/123-receipt.pdf"
        })
      );
    });
    expect(openSpy).toHaveBeenCalledWith(
      "https://signed.example.org/download",
      "_blank",
      "noopener,noreferrer"
    );
    openSpy.mockRestore();
  });

  it("downloads expense exports", async () => {
    render(<App />);

    fireEvent.click(await screen.findByRole("button", { name: /sign in/i }));

    const expensesHeading = await screen.findByRole("heading", { name: /Expenses/i });
    const expensesSection = expensesHeading.closest("section");
    expect(expensesSection).not.toBeNull();
    const scoped = within(expensesSection as HTMLElement);

    fireEvent.click(scoped.getByRole("button", { name: /Export CSV/i }));

    await waitFor(() => {
      expect(apiMocks.fetchExpenseExport).toHaveBeenCalledWith(
        expect.objectContaining({ format: "csv" })
      );
    });
    expect(await screen.findByText(/Downloaded expenses-2026-07-11.csv/i)).toBeInTheDocument();
  });

  it("clears the presenter being advanced when switching events", async () => {
    const { events } = await apiMocks.listEvents();
    const other = { ...events[0]!, eventId: "event-2", name: "PechaKucha Night Vol. 43" };
    apiMocks.listEvents.mockResolvedValueOnce({ ok: true, events: [...events, other] });
    render(<App />);
    fireEvent.click(await screen.findByRole("button", { name: /sign in/i }));
    const form = (await screen.findByRole("heading", { name: "Advance Presenter" })).closest(
      "form"
    )!;
    const presenter = within(form).getAllByRole("combobox")[0]!;
    fireEvent.change(presenter, { target: { value: "presenter-1" } });
    expect(presenter).toHaveValue("presenter-1");

    fireEvent.click(screen.getByRole("button", { name: /Vol\. 43/ }));

    await waitFor(() => expect(presenter).toHaveValue(""));
  });
});
