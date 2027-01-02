import { vi } from "vitest";

// The stand-in for src/lib/api in component tests.
const apiMock = {
  SESSION_REVOKED_EVENT: "pkgo:session-revoked",
  DATA_CHANGED_EVENT: "pkgo:data-changed",
  getMyTaskCount: vi.fn(async () => ({ ok: true, count: 0 })),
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
      slackUserId: "U123",
      dietaryRestrictions: ""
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
        date: "2099-09-01T00:00:00.000Z",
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
              templateId: "presenter-rsvp-rehearsals",
              action: {
                type: "rsvp",
                label: "Open RSVP",
                href: "/presentations/event-1/rsvp",
                performedBy: "assignee",
                completesWhen: "every upcoming session is answered",
                revisitable: true
              },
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
          programDisplayName: "Alex Organizer",
          preferredPronouns: "they/them",
          bio: "Existing presenter bio",
          headshotUrl: "https://example.org/headshot.jpg",
          socialLinks: { instagram: "alexpkn" },
          presentationId: "presentation_user-1",
          dietaryRestrictions: "Vegetarian",
          rsvpBySession: { "session-1": "yes" },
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
  listTaskTriggers: vi.fn(async () => ({ ok: true, triggers: [] })),
  createTaskTrigger: vi.fn(async () => ({ ok: true })),
  patchTaskTrigger: vi.fn(async () => ({ ok: true })),
  deleteTaskTrigger: vi.fn(async () => ({ ok: true })),
  createPresenter: vi.fn(async () => ({ ok: true })),
  patchPresenter: vi.fn(async () => ({ ok: true })),
  patchMe: vi.fn(async () => ({ ok: true, user: {} })),
  invitePresenter: vi.fn(async () => ({ ok: true, invitationSent: true, groups: ["presenter"] })),
  patchPresenterMeEvent: vi.fn(async () => ({ ok: true, user: {}, presenter: {} })),
  createPresenterAssetUpload: vi.fn(async () => ({
    assetKind: "headshot",
    assetKey: "presenter-assets/event-1/user-1/headshot.jpg",
    assetUrl: "https://uploads.example.org/headshot.jpg",
    uploadUrl: "https://uploads.example.org/presigned",
    headers: { "content-type": "image/jpeg" }
  })),
  checkMyEmail: vi.fn(async () => ({ ok: true })),
  syncMyEmail: vi.fn(async () => ({ ok: true })),
  createProfilePhotoUpload: vi.fn(async () => ({
    assetUrl: "https://uploads.example.org/me.jpg",
    uploadUrl: "https://uploads.example.org/presigned",
    headers: { "content-type": "image/jpeg" }
  })),
  updateUser: vi.fn(async () => ({ ok: true })),
  changeUserEmail: vi.fn(async () => ({
    ok: true,
    signInUpdated: true,
    previousAddressNotified: true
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
  getUser: vi.fn(async () => ({ ok: true, user: null, grants: [], history: [] })),
  deleteUser: vi.fn(async () => ({ ok: true })),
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
  deactivateUser: vi.fn(async () => ({ ok: true })),
  getUserHandover: vi.fn(async () => ({ ok: true, taskCount: 0 })),
  reactivateUser: vi.fn(async () => ({ ok: true })),
  archiveUser: vi.fn(async () => ({ ok: true })),
  unarchiveUser: vi.fn(async () => ({ ok: true })),
  listUserComments: vi.fn(async () => ({ ok: true, comments: [] })),
  addUserComment: vi.fn(async () => ({ ok: true })),
  listSessions: vi.fn(async () => ({ ok: true, sessions: [] })),
  createSession: vi.fn(async () => ({ ok: true })),
  patchSession: vi.fn(async () => ({ ok: true })),
  deleteSession: vi.fn(async () => ({ ok: true })),
  listAudit: vi.fn(async () => ({ ok: true, entries: [] })),
  listRecentAudit: vi.fn(async () => ({ ok: true, entries: [] })),
  claimTask: vi.fn(async () => ({ ok: true })),
  completeTask: vi.fn(async () => ({ ok: true })),
  dismissTask: vi.fn(async () => ({ ok: true })),
  removePresenter: vi.fn(async () => ({ ok: true })),
  reorderPresenters: vi.fn(async () => ({ ok: true, presenters: [] })),
  getPresentation: vi.fn(async () => ({
    ok: true,
    presentation: {
      presentationId: "presentation_user-1",
      presenters: [{ userId: "user-1", name: "Alex Organizer" }],
      template: {
        url: "https://1drv.ms/share/abc",
        fileName: "PechaKucha-v42-Alex.pptx",
        lastModifiedAt: "2026-08-03T15:00:00.000Z"
      },
      materials: [
        {
          materialId: "material-1",
          kind: "file",
          name: "deck.pdf",
          addedByName: "Alex Organizer",
          addedAt: "2026-08-01T15:00:00.000Z"
        }
      ]
    }
  })),
  patchPresentation: vi.fn(async () => ({ ok: true })),
  addPresentationMaterial: vi.fn(async () => ({ ok: true })),
  getPresentationFileUrl: vi.fn(async () => ({
    ok: true,
    url: "https://uploads.example.org/signed"
  })),
  provisionPresenterTemplate: vi.fn(async () => ({
    ok: true,
    fileName: "PechaKucha-v42-Pat.pptx",
    notificationQueued: true,
    presenter: {
      eventId: "event-1",
      userId: "presenter-1",
      pipelineStatus: "confirmed",
      templateNotifiedAt: "2026-07-11T00:00:00.000Z",
      createdAt: "2026-01-01T00:00:00.000Z",
      createdBy: "user-1",
      updatedAt: "2026-07-11T00:00:00.000Z"
    }
  })),
  patchEvent: vi.fn(async () => ({ ok: true, event: {} })),
  getRedirects: vi.fn(async () => ({
    ok: true,
    mappings: "/apply -> https://forms.example.org/present 301"
  })),
  putRedirects: vi.fn(async () => ({ ok: true, count: 2 })),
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
  getSlackStatus: vi.fn(async () => ({
    ok: true,
    workspaceConfigured: true,
    signInConfigured: true
  })),
  startSlackSignIn: vi.fn(async () => ({ ok: true, url: "https://slack.com/openid/connect" })),
  completeSlackSignIn: vi.fn(async () => ({ ok: true, verified: true, user: {} })),
  setSlackAccess: vi.fn(async () => ({ ok: true, user: {} })),
  linkUserSlack: vi.fn(async () => ({ ok: true, verified: true, user: {} })),
  unlinkUserSlack: vi.fn(async () => ({ ok: true, user: {} })),
  linkSlackByEmail: vi.fn(async () => ({
    ok: true,
    verified: true,
    user: { slackUserId: "UALICE1" },
    slackProfile: { slackUserId: "UALICE1", displayName: "Alice" }
  })),
  unlinkSlack: vi.fn(async () => ({ ok: true })),
  getEvent: vi.fn(async (input: { eventId: string }) => ({
    ok: true,
    event: {
      eventId: input.eventId,
      slug: "v50",
      name: "Volunteer Night",
      isVolume: false,
      date: "2026-09-01T00:00:00.000Z",
      venueName: "The Orange Peel",
      status: "planned"
    }
  })),
  getMyRsvp: vi.fn(async () => ({
    ok: true,
    rsvp: {
      sessions: [
        {
          sessionId: "session-1",
          eventId: "event-1",
          kind: "rehearsal_1",
          date: "2026-08-20T18:00:00.000Z"
        }
      ],
      rsvpBySession: {},
      rsvpNotesBySession: {},
      event: { name: "Vol. 42" }
    }
  })),
  putMyRsvp: vi.fn(async () => ({ ok: true })),
  listEventTasks: vi.fn<(input?: { eventId: string }) => Promise<{ ok: boolean; tasks: any[] }>>(
    async () => ({ ok: true, tasks: [] })
  ),
  // Put together from the mocks above, so that a test changing one of them changes this too.
  getWorkspace: vi.fn(async (): Promise<any> => {
    const { events } = await apiMock.listEvents();
    const dashboards = await Promise.all(
      events.map(async () => (await apiMock.getEventDashboard()).dashboard)
    );
    const general = await apiMock.listEventTasks({ eventId: "general" });
    return {
      ok: true,
      events,
      sessions: dashboards.flatMap((dashboard) => dashboard.sessions),
      tasks: [...dashboards.flatMap((dashboard) => dashboard.tasks), ...general.tasks]
    };
  }),
  listVenues: vi.fn(async () => ({
    ok: true,
    venues: [{ venueId: "venue-1", name: "Eulogy" }]
  })),
  createVenue: vi.fn(async (input: { body: { name: string } }) => ({
    ok: true,
    venue: { venueId: "venue-2", name: input.body.name }
  })),
  patchVenue: vi.fn(async () => ({ ok: true, venue: { venueId: "venue-1", name: "Eulogy" } })),
  deleteVenue: vi.fn(async () => ({ ok: true })),
  getProposalIntake: vi.fn(async () => ({ ok: true, intake: { open: true } })),
  setProposalIntake: vi.fn(async () => ({ ok: true, intake: { open: false } })),
  listProposals: vi.fn(async () => ({ ok: true, proposals: [] })),
  getProposal: vi.fn(async () => ({ ok: true, proposal: null })),
  updateProposal: vi.fn(async () => ({ ok: true })),
  listContacts: vi.fn(async () => ({
    ok: true,
    contacts: [
      {
        userId: "user-7",
        name: "Robin Returning",
        email: "robin@example.org",
        phone: "+18285550123",
        status: "contact",
        history: [
          {
            eventId: "event-0",
            eventName: "Vol. 41",
            eventDate: "2025-05-01",
            outcome: "presented"
          }
        ]
      }
    ]
  }))
};

export default apiMock;
