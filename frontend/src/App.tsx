import { Hub } from "aws-amplify/utils";
import { FormEvent, useEffect, useMemo, useRef, useState } from "react";
import { configureAmplify } from "./lib/amplify";
import { getConfig } from "./lib/config";
import {
  addUserComment,
  claimTask,
  completeTask,
  createEvent,
  createEventTask,
  createPresenter,
  createSession,
  createSponsor,
  createUser,
  deleteSponsor,
  disableUserAccount,
  dismissTask,
  enableUserAccount,
  fetchExpenseExport,
  getEventDashboard,
  isPrivateAssetValue,
  resolveAsset,
  getMe,
  getRehearsalSummaries,
  queueRehearsalSummaries,
  getUserAccount,
  getUser,
  invitePresenter,
  inviteUser,
  issueGrant,
  linkSlack,
  linkSlackByEmail,
  listAudit,
  listEvents,
  listPresenterMeEvents,
  listSitePages,
  listSponsors,
  listUserComments,
  listUsers,
  patchEvent,
  patchPresenter,
  patchSponsor,
  provisionPresenterTemplate,
  putSitePage,
  patchPresenterMeEvent,
  patchSession,
  patchTask,
  patchMe,
  patchExpense,
  reorderPresenters,
  resetUserPassword,
  revokeGrant,
  syncPresenterMailchimp,
  unlinkSlack,
  listExpenses,
  createExpense,
  type AuditEntry,
  type CommentRecord,
  type CurrentMeResponse,
  type ExpenseRecord,
  type EventDashboard,
  type EventRecord,
  type GrantRecord,
  type PresenterOnEventRecord,
  type RehearsalSummaryRecord,
  type SessionRecord,
  type SitePageRecord,
  type SponsorRecord,
  type UserAccountRecord,
  type UserRecord
} from "./lib/api";
import { BioEditor, sanitizeBioHtml } from "./components/BioEditor";
import { InlineTaskList, relatedTasks, tasksForAnchor } from "./components/InlineTaskList";
import { ShortcutHelp } from "./components/ShortcutHelp";
import {
  changePassword,
  confirmPasswordReset,
  completeNewPassword,
  confirmEmailOtp,
  getSessionIdentity,
  loginWithEmailOtp,
  loginWithPassword,
  requestPasswordReset,
  logout
} from "./lib/auth";
import { uploadPresenterAsset } from "./lib/uploads";

interface UiSession {
  username: string;
  roles: string[];
  token: string;
}

interface OrganizerState {
  events: EventRecord[];
  users: UserRecord[];
  selectedEventId: string;
  dashboard: EventDashboard | null;
}

interface PresenterState {
  events: Array<{ event: EventRecord; presenter: PresenterOnEventRecord }>;
}

interface UserDetailState {
  user: UserRecord;
  grants: GrantRecord[];
  comments: CommentRecord[];
  audit: AuditEntry[];
  account: UserAccountRecord;
}

type AuthStep =
  | "sign_in"
  | "new_password_required"
  | "email_code_required"
  | "password_reset_required";
type GrantKind = "org" | "event" | "standing";

const initialEventForm = {
  slug: "",
  name: "",
  date: "",
  venueName: "",
  isVolume: true,
  volumeNumber: ""
};

const initialTaskForm = {
  title: "",
  dueDate: "",
  assignmentMode: "assigned",
  sourceEntityType: "" as "" | "Session" | "PresenterOnEvent",
  sourceEntityId: "",
  targetAnchor: ""
};

const initialPresenterForm = {
  email: "",
  displayName: "",
  pipelineStatus: "prospective"
};

const initialPresenterUpdate = {
  userId: "",
  pipelineStatus: "confirmed"
};

const initialPresenterProfileForm = {
  eventId: "",
  programDisplayName: "",
  preferredPronouns: "",
  bio: "",
  headshotUrl: "",
  instagram: "",
  bluesky: "",
  linkedin: "",
  website: "",
  presentationUploadUrl: "",
  externalPresentationUrl: "",
  dietaryRestrictions: "",
  rsvpBySession: {} as Record<string, string>,
  mailingListGeneral: false,
  mailingListPresenterAlumni: false,
  videoProofApproved: false
};

const initialSessionForm = {
  sessionId: "",
  kind: "rehearsal_1",
  date: "",
  startTime: "",
  endTime: "",
  venueOverride: "",
  isVirtual: false,
  meetingUrl: "",
  presenterRsvpDeadline: "",
  notes: ""
};

const initialUserForm = {
  email: "",
  displayName: "",
  phone: ""
};

const initialGrantForm = {
  kind: "org" as GrantKind,
  role: "organizer",
  eventId: "",
  expiresAt: ""
};

const initialExpenseForm = {
  eventId: "",
  paidByUserId: "",
  merchant: "",
  category: "",
  amountCents: "",
  currency: "USD",
  status: "submitted",
  comment: "",
  receiptAssetUrl: "",
  occurredAt: ""
};

function isOrganizer(session: UiSession | null, me: CurrentMeResponse | null): boolean {
  if (!session || !me) {
    return false;
  }

  return me.grants.some(
    (grant) => grant.kind === "org" && (grant.role === "organizer" || grant.role === "admin")
  );
}

function isPresenter(me: CurrentMeResponse | null): boolean {
  return Boolean(me?.grants.some((grant) => grant.role === "presenter"));
}

function prettyDate(value: string | undefined): string {
  if (!value) {
    return "-";
  }

  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    return value;
  }

  return date.toLocaleString();
}

function compactJson(value: unknown): string {
  if (value == null) {
    return "-";
  }

  const text = JSON.stringify(value);
  return text.length > 120 ? `${text.slice(0, 117)}...` : text;
}

function defaultRoleForKind(kind: GrantKind): string {
  if (kind === "org") {
    return "organizer";
  }

  if (kind === "standing") {
    return "volunteer";
  }

  return "presenter";
}

function availableRoles(kind: GrantKind): string[] {
  if (kind === "org") {
    return ["organizer", "admin"];
  }

  if (kind === "standing") {
    return ["volunteer"];
  }

  return ["presenter", "emcee", "volunteer"];
}

function canInvitePresenter(presenter: PresenterOnEventRecord): boolean {
  return presenter.pipelineStatus !== "confirmed" && presenter.pipelineStatus !== "declined";
}

function prettySessionLabel(session: SessionRecord): string {
  return `${session.kind.replaceAll("_", " ")} · ${prettyDate(session.date)}`;
}

export function App() {
  const config = useMemo(() => getConfig(), []);

  const [username, setUsername] = useState("organizer@example.org");
  const [password, setPassword] = useState("TempPassw0rd!");
  const [newPassword, setNewPassword] = useState("");
  const [emailCode, setEmailCode] = useState("");
  const [passwordResetCode, setPasswordResetCode] = useState("");
  const [passwordResetNewPassword, setPasswordResetNewPassword] = useState("");
  const [currentPassword, setCurrentPassword] = useState("");
  const [changePasswordNext, setChangePasswordNext] = useState("");
  const [authStep, setAuthStep] = useState<AuthStep>("sign_in");
  const [session, setSession] = useState<UiSession | null>(null);
  const [me, setMe] = useState<CurrentMeResponse | null>(null);
  const [status, setStatus] = useState("Signed out");
  const [restoringSession, setRestoringSession] = useState(true);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const [organizerState, setOrganizerState] = useState<OrganizerState>({
    events: [],
    users: [],
    selectedEventId: "",
    dashboard: null
  });
  const [presenterState, setPresenterState] = useState<PresenterState>({ events: [] });

  const [eventForm, setEventForm] = useState(initialEventForm);
  const [taskForm, setTaskForm] = useState(initialTaskForm);
  const [presenterForm, setPresenterForm] = useState(initialPresenterForm);
  const [presenterUpdate, setPresenterUpdate] = useState(initialPresenterUpdate);
  const [sessionForm, setSessionForm] = useState(initialSessionForm);
  const [userForm, setUserForm] = useState(initialUserForm);
  const [grantForm, setGrantForm] = useState(initialGrantForm);
  const [expenseForm, setExpenseForm] = useState(initialExpenseForm);
  const [expenses, setExpenses] = useState<ExpenseRecord[]>([]);
  const [rehearsalSummaries, setRehearsalSummaries] = useState<RehearsalSummaryRecord[] | null>(
    null
  );
  const [reimburseDrafts, setReimburseDrafts] = useState<
    Record<string, { toUserId: string; amountCents: string; note: string }>
  >({});
  const [dragPresenterId, setDragPresenterId] = useState<string | null>(null);
  const [sponsors, setSponsors] = useState<SponsorRecord[]>([]);
  const [sitePages, setSitePages] = useState<SitePageRecord[]>([]);
  const [sponsorForm, setSponsorForm] = useState({
    name: "",
    tier: "",
    url: "",
    logoUrl: "",
    blurb: ""
  });
  const [sitePageForm, setSitePageForm] = useState({
    pageId: "what-is-pechakucha",
    title: "",
    bodyHtml: "",
    heroImageUrl: "",
    published: false
  });
  const [programDraft, setProgramDraft] = useState<{
    publicDescription: string;
    ticketUrl: string;
    posterImageUrl: string;
  } | null>(null);
  const [presenterDetailDrafts, setPresenterDetailDrafts] = useState<
    Record<
      string,
      {
        programDisplayName: string;
        emceeNotes: string;
        internalNotes: string;
        includeInProgram: boolean;
      }
    >
  >({});
  const [userSearch, setUserSearch] = useState("");
  const [commentBody, setCommentBody] = useState("");
  const [slackUserId, setSlackUserId] = useState("");
  const [profileName, setProfileName] = useState("");
  const [profilePhone, setProfilePhone] = useState("");
  const [presenterProfileForm, setPresenterProfileForm] = useState(initialPresenterProfileForm);
  const [selectedUserId, setSelectedUserId] = useState("");
  const [selectedUserDetail, setSelectedUserDetail] = useState<UserDetailState | null>(null);
  const [auditQuery, setAuditQuery] = useState({ entityType: "User", entityId: "" });
  const [auditEntries, setAuditEntries] = useState<AuditEntry[]>([]);
  const [showChangePassword, setShowChangePassword] = useState(false);
  const [shortcutHelpOpen, setShortcutHelpOpen] = useState(false);
  const chordRef = useRef<string | null>(null);
  const [notificationPrefs, setNotificationPrefs] = useState({
    email: true,
    sms: true,
    slack: true
  });

  useEffect(() => {
    configureAmplify();

    const stopListening = Hub.listen("auth", ({ payload }) => {
      if (
        payload.event === "tokenRefresh_failure" &&
        payload.data?.error?.name === "NotAuthorizedException"
      ) {
        resetSignedInState();
        setStatus("Your session expired; sign in again");
      }
    });

    void restoreSession();

    return stopListening;
  }, []);

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      const target = event.target as HTMLElement | null;
      const inEditable =
        target?.tagName === "INPUT" ||
        target?.tagName === "TEXTAREA" ||
        target?.tagName === "SELECT" ||
        target?.isContentEditable;

      if (event.key === "Escape") {
        setShortcutHelpOpen(false);
        chordRef.current = null;
        return;
      }

      if (!inEditable && event.key === "?") {
        event.preventDefault();
        setShortcutHelpOpen(true);
        chordRef.current = null;
        return;
      }

      if (inEditable) {
        return;
      }

      if (event.key.toLowerCase() === "g") {
        chordRef.current = "g";
        return;
      }

      if (chordRef.current === "g") {
        chordRef.current = null;
        const anchorId =
          event.key.toLowerCase() === "s"
            ? "sign-in"
            : event.key.toLowerCase() === "p"
              ? "presenter-self-service"
              : event.key.toLowerCase() === "u"
                ? "users-access"
                : null;

        if (anchorId) {
          document.getElementById(anchorId)?.scrollIntoView({ behavior: "smooth", block: "start" });
        }
      }

      if (event.key === "]") {
        const actionables = Array.from(
          document.querySelectorAll<HTMLElement>(
            "button:not([disabled]), a[href], input:not([disabled]), select:not([disabled]), textarea:not([disabled])"
          )
        );
        const currentIndex = actionables.findIndex((item) => item === document.activeElement);
        const next = actionables[currentIndex + 1] ?? actionables[0];
        next?.focus();
      }

      if (event.key === "[") {
        const actionables = Array.from(
          document.querySelectorAll<HTMLElement>(
            "button:not([disabled]), a[href], input:not([disabled]), select:not([disabled]), textarea:not([disabled])"
          )
        );
        const currentIndex = actionables.findIndex((item) => item === document.activeElement);
        const previous =
          currentIndex <= 0 ? actionables[actionables.length - 1] : actionables[currentIndex - 1];
        previous?.focus();
      }
    }

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  function sessionLabelFor(sessionId: string): string {
    const match = organizerState.dashboard?.sessions.find((item) => item.sessionId === sessionId);
    return match ? prettySessionLabel(match) : sessionId;
  }

  function nameFor(userId: string): string {
    return organizerState.users.find((user) => user.userId === userId)?.displayName ?? userId;
  }

  async function saveProfile() {
    if (!session) {
      return;
    }

    await withRefresh(async () => {
      await patchMe({
        baseUrl: config.appApiUrl,
        token: session.token,
        body: { displayName: profileName, phone: profilePhone }
      });
      setNotice("Profile saved");
    });
  }

  async function refreshMe(currentSession: UiSession) {
    const meResponse = await getMe({ baseUrl: config.appApiUrl, token: currentSession.token });
    const canManageSlackReminders = isOrganizer(currentSession, meResponse);
    setMe(meResponse);
    setProfileName(meResponse.user.displayName);
    setProfilePhone(meResponse.user.phone ?? "");
    setSlackUserId(meResponse.user.slackUserId ?? "");
    setNotificationPrefs({
      email: meResponse.user.notificationPreferences?.channels?.email !== false,
      sms: meResponse.user.notificationPreferences?.channels?.sms !== false,
      slack: canManageSlackReminders
        ? meResponse.user.notificationPreferences?.channels?.slack !== false
        : false
    });
    return meResponse;
  }

  async function refreshOrganizer(currentSession: UiSession, meResponse: CurrentMeResponse) {
    if (!isOrganizer(currentSession, meResponse)) {
      setOrganizerState({ events: [], users: [], selectedEventId: "", dashboard: null });
      setExpenses([]);
      setSponsors([]);
      setSitePages([]);
      return;
    }

    const [eventsResponse, usersResponse, expensesResponse, sponsorsResponse, pagesResponse] =
      await Promise.all([
        listEvents({ baseUrl: config.appApiUrl, token: currentSession.token }),
        // Archived users are still needed to name them on past records.
        listUsers({
          baseUrl: config.appApiUrl,
          token: currentSession.token,
          includeArchived: true
        }),
        listExpenses({ baseUrl: config.appApiUrl, token: currentSession.token }),
        listSponsors({ baseUrl: config.appApiUrl, token: currentSession.token }),
        listSitePages({ baseUrl: config.appApiUrl, token: currentSession.token })
      ]);

    const selectedEventId =
      organizerState.selectedEventId || eventsResponse.events[0]?.eventId || "";
    let dashboard: EventDashboard | null = null;

    if (selectedEventId) {
      const dashboardResponse = await getEventDashboard({
        baseUrl: config.appApiUrl,
        token: currentSession.token,
        eventId: selectedEventId
      });
      dashboard = dashboardResponse.dashboard;
    }

    setOrganizerState({
      events: eventsResponse.events,
      users: usersResponse.users,
      selectedEventId,
      dashboard
    });
    setExpenses(expensesResponse.expenses);
    setSponsors(sponsorsResponse.sponsors);
    setSitePages(pagesResponse.pages);
  }

  async function refreshPresenter(currentSession: UiSession) {
    const presenterEvents = await listPresenterMeEvents({
      baseUrl: config.appApiUrl,
      token: currentSession.token
    });
    setPresenterState({ events: presenterEvents.events });

    if (presenterEvents.events[0]) {
      const selectedEvent =
        presenterEvents.events.find(
          ({ event }) => event.eventId === presenterProfileForm.eventId
        ) ?? presenterEvents.events[0];

      setPresenterProfileForm((current) => ({
        ...current,
        eventId: selectedEvent?.event.eventId ?? "",
        programDisplayName: selectedEvent?.presenter.programDisplayName ?? "",
        preferredPronouns: selectedEvent?.presenter.preferredPronouns ?? me?.user.pronouns ?? "",
        bio: selectedEvent?.presenter.bio ?? "",
        headshotUrl: selectedEvent?.presenter.headshotUrl ?? "",
        instagram: selectedEvent?.presenter.socialLinks?.instagram ?? "",
        bluesky: selectedEvent?.presenter.socialLinks?.bluesky ?? "",
        linkedin: selectedEvent?.presenter.socialLinks?.linkedin ?? "",
        website: selectedEvent?.presenter.socialLinks?.website ?? "",
        presentationUploadUrl: selectedEvent?.presenter.presentationUploadUrl ?? "",
        externalPresentationUrl: selectedEvent?.presenter.externalPresentationUrl ?? "",
        dietaryRestrictions: selectedEvent?.presenter.dietaryRestrictions ?? "",
        rsvpBySession: selectedEvent?.presenter.rsvpBySession ?? {},
        mailingListGeneral: selectedEvent?.presenter.mailingListPreferences?.general === true,
        mailingListPresenterAlumni:
          selectedEvent?.presenter.mailingListPreferences?.presenterAlumni === true,
        videoProofApproved: Boolean(selectedEvent?.presenter.videoProofApprovedAt)
      }));
    }
  }

  async function readUserDetail(
    currentSession: UiSession,
    userId: string
  ): Promise<UserDetailState> {
    const [userResponse, commentsResponse, accountResponse, auditResponse] = await Promise.all([
      getUser({ baseUrl: config.appApiUrl, token: currentSession.token, userId }),
      listUserComments({ baseUrl: config.appApiUrl, token: currentSession.token, userId }),
      getUserAccount({ baseUrl: config.appApiUrl, token: currentSession.token, userId }),
      listAudit({
        baseUrl: config.appApiUrl,
        token: currentSession.token,
        entityType: "User",
        entityId: userId
      })
    ]);

    return {
      user: userResponse.user,
      grants: userResponse.grants,
      comments: commentsResponse.comments,
      audit: auditResponse.entries,
      account: accountResponse
    };
  }

  async function refreshAll(currentSession: UiSession) {
    const meResponse = await refreshMe(currentSession);
    await refreshOrganizer(currentSession, meResponse);
    await refreshPresenter(currentSession);
  }

  async function completeSessionSignIn() {
    const identity = await getSessionIdentity();
    setSession(identity);
    setUsername(identity.username);
    setAuthStep("sign_in");
    setNewPassword("");
    setEmailCode("");
    setStatus(`Signed in as ${identity.username}`);
    await refreshAll(identity);
  }

  async function restoreSession() {
    try {
      let identity: UiSession;
      try {
        identity = await getSessionIdentity();
      } catch {
        return;
      }

      setSession(identity);
      setUsername(identity.username);
      setStatus(`Signed in as ${identity.username}`);
      await refreshAll(identity);
    } catch (value) {
      setError(value instanceof Error ? value.message : String(value));
    } finally {
      setRestoringSession(false);
    }
  }

  function submitSignInForm(event: FormEvent) {
    event.preventDefault();
    if (busy) {
      return;
    }

    if (authStep === "email_code_required") {
      void handleConfirmEmailCode();
    } else if (authStep === "password_reset_required") {
      void handleConfirmPasswordReset();
    } else if (authStep === "new_password_required") {
      void handleCompleteNewPassword();
    } else {
      void handleSignIn();
    }
  }

  async function handleSignIn() {
    setBusy(true);
    setError("");
    setNotice("");
    setStatus("Signing in...");

    try {
      const result = await loginWithPassword({ username, password });
      if (result.nextStep.kind === "new_password_required") {
        setAuthStep("new_password_required");
        setStatus("Set a new password to complete sign in");
        return;
      }

      if (result.nextStep.kind === "email_code_required") {
        setAuthStep("email_code_required");
        setStatus(`Enter the code sent to ${username}`);
        return;
      }

      await completeSessionSignIn();
    } catch (value) {
      const message = value instanceof Error ? value.message : String(value);
      setError(message);
      setStatus("Sign in failed");
    } finally {
      setBusy(false);
    }
  }

  async function handleEmailCodeSignIn() {
    setBusy(true);
    setError("");
    setNotice("");
    setStatus("Requesting sign-in code...");

    try {
      const result = await loginWithEmailOtp({ username });
      if (result.nextStep.kind === "email_code_required") {
        setAuthStep("email_code_required");
        setStatus(`Enter the code sent to ${username}`);
        return;
      }

      await completeSessionSignIn();
    } catch (value) {
      const message = value instanceof Error ? value.message : String(value);
      setError(message);
      setStatus("Email-code sign in failed");
    } finally {
      setBusy(false);
    }
  }

  async function handleCompleteNewPassword() {
    setBusy(true);
    setError("");
    setNotice("");
    setStatus("Updating password...");

    try {
      await completeNewPassword({ password: newPassword });
      await completeSessionSignIn();
    } catch (value) {
      const message = value instanceof Error ? value.message : String(value);
      setError(message);
      setStatus("Password update failed");
    } finally {
      setBusy(false);
    }
  }

  async function handleConfirmEmailCode() {
    setBusy(true);
    setError("");
    setNotice("");
    setStatus("Confirming sign-in code...");

    try {
      await confirmEmailOtp({ code: emailCode });
      await completeSessionSignIn();
    } catch (value) {
      const message = value instanceof Error ? value.message : String(value);
      setError(message);
      setStatus("Email-code confirmation failed");
    } finally {
      setBusy(false);
    }
  }

  async function handleRequestPasswordReset() {
    setBusy(true);
    setError("");
    setNotice("");
    setStatus("Sending password setup/reset email...");

    try {
      await requestPasswordReset({ username });
      setAuthStep("password_reset_required");
      setStatus(`Enter the password setup code sent to ${username}`);
    } catch (value) {
      const message = value instanceof Error ? value.message : String(value);
      setError(message);
      setStatus("Password setup/reset failed to start");
    } finally {
      setBusy(false);
    }
  }

  async function handleConfirmPasswordReset() {
    setBusy(true);
    setError("");
    setNotice("");
    setStatus("Saving new password...");

    try {
      await confirmPasswordReset({
        username,
        code: passwordResetCode,
        password: passwordResetNewPassword
      });
      setAuthStep("sign_in");
      setPassword(passwordResetNewPassword);
      setPasswordResetCode("");
      setPasswordResetNewPassword("");
      setNotice("Password saved. You can now sign in with password or email code.");
      setStatus("Password ready");
    } catch (value) {
      const message = value instanceof Error ? value.message : String(value);
      setError(message);
      setStatus("Password setup/reset failed");
    } finally {
      setBusy(false);
    }
  }

  async function handleChangePassword() {
    setBusy(true);
    setError("");
    setNotice("");
    setStatus("Changing password...");

    try {
      await changePassword({ oldPassword: currentPassword, newPassword: changePasswordNext });
      setCurrentPassword("");
      setChangePasswordNext("");
      setShowChangePassword(false);
      setNotice("Password changed");
      setStatus("Password updated");
    } catch (value) {
      const message = value instanceof Error ? value.message : String(value);
      setError(message);
      setStatus("Password change failed");
    } finally {
      setBusy(false);
    }
  }

  async function handleSignOut() {
    await logout();
    resetSignedInState();
  }

  function resetSignedInState() {
    setSession(null);
    setMe(null);
    setOrganizerState({ events: [], users: [], selectedEventId: "", dashboard: null });
    setPresenterState({ events: [] });
    setSelectedUserId("");
    setSelectedUserDetail(null);
    setAuditEntries([]);
    setAuditQuery({ entityType: "User", entityId: "" });
    setAuthStep("sign_in");
    setNewPassword("");
    setEmailCode("");
    setPasswordResetCode("");
    setPasswordResetNewPassword("");
    setCurrentPassword("");
    setChangePasswordNext("");
    setShowChangePassword(false);
    setNotice("");
    setError("");
    setStatus("Signed out");
  }

  async function withRefresh(
    run: () => Promise<void>,
    afterRefresh?: (currentSession: UiSession) => Promise<void>
  ) {
    if (!session) {
      return;
    }

    setBusy(true);
    setError("");
    try {
      await run();
      await refreshAll(session);
      if (afterRefresh) {
        await afterRefresh(session);
      }
    } catch (value) {
      setError(value instanceof Error ? value.message : String(value));
    } finally {
      setBusy(false);
    }
  }

  async function loadUserDetail(userId: string) {
    if (!session) {
      return;
    }

    setBusy(true);
    setError("");
    try {
      const detail = await readUserDetail(session, userId);
      setSelectedUserId(userId);
      setSelectedUserDetail(detail);
      setAuditQuery({ entityType: "User", entityId: userId });
      setAuditEntries(detail.audit);
    } catch (value) {
      setError(value instanceof Error ? value.message : String(value));
    } finally {
      setBusy(false);
    }
  }

  async function loadAudit(entityType: string, entityId: string) {
    if (!session || !entityType || !entityId) {
      return;
    }

    setBusy(true);
    setError("");
    try {
      const response = await listAudit({
        baseUrl: config.appApiUrl,
        token: session.token,
        entityType,
        entityId
      });
      setAuditEntries(response.entries);
    } catch (value) {
      setError(value instanceof Error ? value.message : String(value));
    } finally {
      setBusy(false);
    }
  }

  async function submitEvent(event: FormEvent) {
    event.preventDefault();
    if (!session) {
      return;
    }

    await withRefresh(async () => {
      await createEvent({
        baseUrl: config.appApiUrl,
        token: session.token,
        body: {
          slug: eventForm.slug,
          name: eventForm.name || undefined,
          date: eventForm.date,
          venueName: eventForm.venueName || "TBD",
          isVolume: eventForm.isVolume,
          volumeNumber: eventForm.volumeNumber ? Number(eventForm.volumeNumber) : undefined,
          status: "planned"
        }
      });

      setEventForm(initialEventForm);
      setNotice("Event created");
    });
  }

  async function submitTask(event: FormEvent) {
    event.preventDefault();
    if (!session || !organizerState.selectedEventId) {
      return;
    }

    await withRefresh(async () => {
      await createEventTask({
        baseUrl: config.appApiUrl,
        token: session.token,
        eventId: organizerState.selectedEventId,
        body: {
          title: taskForm.title,
          dueDate: taskForm.dueDate || undefined,
          assignmentMode: taskForm.assignmentMode as "assigned" | "claimable",
          sourceEntityType: taskForm.sourceEntityType || undefined,
          sourceEntityId: taskForm.sourceEntityId || undefined,
          targetAnchor: taskForm.targetAnchor || undefined,
          eligibleRoles:
            taskForm.assignmentMode === "claimable" ? ["volunteer", "organizer"] : ["organizer"]
        }
      });

      setTaskForm(initialTaskForm);
      setNotice("Task created");
    });
  }

  async function submitPresenter(event: FormEvent) {
    event.preventDefault();
    if (!session || !organizerState.selectedEventId) {
      return;
    }

    await withRefresh(async () => {
      const result = await createPresenter({
        baseUrl: config.appApiUrl,
        token: session.token,
        eventId: organizerState.selectedEventId,
        body: {
          email: presenterForm.email,
          displayName: presenterForm.displayName || undefined,
          pipelineStatus: presenterForm.pipelineStatus
        }
      });

      setPresenterForm(initialPresenterForm);
      setNotice(
        result.presenter.pipelineStatus === "invited"
          ? `Presenter invited: ${result.user.email ?? result.user.displayName}`
          : `Presenter attached: ${result.user.displayName}`
      );
    });
  }

  async function submitPresenterUpdate(event: FormEvent) {
    event.preventDefault();
    if (!session || !organizerState.selectedEventId || !presenterUpdate.userId) {
      return;
    }

    await withRefresh(async () => {
      await patchPresenter({
        baseUrl: config.appApiUrl,
        token: session.token,
        eventId: organizerState.selectedEventId,
        userId: presenterUpdate.userId,
        body: {
          pipelineStatus: presenterUpdate.pipelineStatus
        }
      });

      setNotice(`Presenter updated: ${nameFor(presenterUpdate.userId)}`);
    });
  }

  async function submitSession(event: FormEvent) {
    event.preventDefault();
    if (!session || !organizerState.selectedEventId) {
      return;
    }

    await withRefresh(async () => {
      const body = {
        kind: sessionForm.kind,
        date: sessionForm.date,
        startTime: sessionForm.startTime || undefined,
        endTime: sessionForm.endTime || undefined,
        venueOverride: sessionForm.venueOverride || undefined,
        isVirtual: sessionForm.isVirtual,
        meetingUrl: sessionForm.meetingUrl || undefined,
        presenterRsvpDeadline: sessionForm.presenterRsvpDeadline || undefined,
        notes: sessionForm.notes || undefined
      };

      if (sessionForm.sessionId) {
        await patchSession({
          baseUrl: config.appApiUrl,
          token: session.token,
          eventId: organizerState.selectedEventId,
          sessionId: sessionForm.sessionId,
          body
        });
        setNotice("Session updated");
      } else {
        await createSession({
          baseUrl: config.appApiUrl,
          token: session.token,
          eventId: organizerState.selectedEventId,
          body
        });
        setNotice("Session created");
      }

      setSessionForm(initialSessionForm);
    });
  }

  function editSession(sessionRecord: SessionRecord) {
    setSessionForm({
      sessionId: sessionRecord.sessionId,
      kind: sessionRecord.kind,
      date: sessionRecord.date,
      startTime: sessionRecord.startTime ?? "",
      endTime: sessionRecord.endTime ?? "",
      venueOverride: sessionRecord.venueOverride ?? "",
      isVirtual: sessionRecord.isVirtual ?? false,
      meetingUrl: sessionRecord.meetingUrl ?? "",
      presenterRsvpDeadline: sessionRecord.presenterRsvpDeadline ?? "",
      notes: sessionRecord.notes ?? ""
    });
  }

  async function submitUser(event: FormEvent) {
    event.preventDefault();
    if (!session) {
      return;
    }

    let createdUserId = "";
    await withRefresh(
      async () => {
        const result = await createUser({
          baseUrl: config.appApiUrl,
          token: session.token,
          body: {
            email: userForm.email || undefined,
            displayName: userForm.displayName || undefined,
            phone: userForm.phone || undefined
          }
        });
        createdUserId = result.user.userId;
        setUserForm(initialUserForm);
        setNotice(`User created: ${result.user.displayName}`);
      },
      async (currentSession) => {
        if (!createdUserId) {
          return;
        }

        const detail = await readUserDetail(currentSession, createdUserId);
        setSelectedUserId(createdUserId);
        setSelectedUserDetail(detail);
        setAuditQuery({ entityType: "User", entityId: createdUserId });
        setAuditEntries(detail.audit);
      }
    );
  }

  async function submitGrant(event: FormEvent) {
    event.preventDefault();
    if (!session || !selectedUserId) {
      return;
    }

    await withRefresh(
      async () => {
        await issueGrant({
          baseUrl: config.appApiUrl,
          token: session.token,
          userId: selectedUserId,
          body: {
            kind: grantForm.kind,
            role: grantForm.role,
            eventId:
              grantForm.kind === "event"
                ? grantForm.eventId || organizerState.selectedEventId || undefined
                : undefined,
            expiresAt: grantForm.expiresAt || undefined
          }
        });
        setGrantForm({ ...initialGrantForm, eventId: organizerState.selectedEventId || "" });
        setNotice("Grant issued");
      },
      async (currentSession) => {
        const detail = await readUserDetail(currentSession, selectedUserId);
        setSelectedUserDetail(detail);
        setAuditEntries(detail.audit);
      }
    );
  }

  async function handleRevokeGrant(grantId: string) {
    if (!session || !selectedUserId) {
      return;
    }

    await withRefresh(
      async () => {
        await revokeGrant({
          baseUrl: config.appApiUrl,
          token: session.token,
          userId: selectedUserId,
          grantId
        });
        setNotice(`Grant revoked: ${grantId}`);
      },
      async (currentSession) => {
        const detail = await readUserDetail(currentSession, selectedUserId);
        setSelectedUserDetail(detail);
        setAuditEntries(detail.audit);
      }
    );
  }

  async function handleInviteUser() {
    if (!session || !selectedUserId) {
      return;
    }

    await withRefresh(
      async () => {
        const result = await inviteUser({
          baseUrl: config.appApiUrl,
          token: session.token,
          userId: selectedUserId
        });
        setNotice(
          result.invitationSent
            ? `Invitation sent or resent to ${result.user.email ?? result.user.displayName}`
            : `Groups synced for ${result.user.displayName}`
        );
      },
      async (currentSession) => {
        const detail = await readUserDetail(currentSession, selectedUserId);
        setSelectedUserDetail(detail);
        setAuditEntries(detail.audit);
      }
    );
  }

  async function handleResetSelectedUserPassword() {
    if (!session || !selectedUserId) {
      return;
    }

    await withRefresh(
      async () => {
        const result = await resetUserPassword({
          baseUrl: config.appApiUrl,
          token: session.token,
          userId: selectedUserId
        });
        setNotice(
          result.passwordResetSent
            ? `Password setup/reset email sent to ${result.user.email ?? result.user.displayName}`
            : `No Cognito account exists yet for ${result.user.displayName}`
        );
      },
      async (currentSession) => {
        const detail = await readUserDetail(currentSession, selectedUserId);
        setSelectedUserDetail(detail);
        setAuditEntries(detail.audit);
      }
    );
  }

  async function handleToggleSelectedUserAccount(nextEnabled: boolean) {
    if (!session || !selectedUserId) {
      return;
    }

    await withRefresh(
      async () => {
        const result = nextEnabled
          ? await enableUserAccount({
              baseUrl: config.appApiUrl,
              token: session.token,
              userId: selectedUserId
            })
          : await disableUserAccount({
              baseUrl: config.appApiUrl,
              token: session.token,
              userId: selectedUserId
            });

        setNotice(
          result.accountUpdated
            ? `${nextEnabled ? "Enabled" : "Disabled"} sign-in for ${result.user.email ?? result.user.displayName}`
            : `No Cognito account exists yet for ${result.user.displayName}`
        );
      },
      async (currentSession) => {
        const detail = await readUserDetail(currentSession, selectedUserId);
        setSelectedUserDetail(detail);
        setAuditEntries(detail.audit);
      }
    );
  }

  async function submitComment(event: FormEvent) {
    event.preventDefault();
    if (!session || !selectedUserId || !commentBody.trim()) {
      return;
    }

    await withRefresh(
      async () => {
        await addUserComment({
          baseUrl: config.appApiUrl,
          token: session.token,
          userId: selectedUserId,
          body: {
            body: commentBody.trim(),
            visibility: "organizer_only"
          }
        });
        setCommentBody("");
        setNotice("Comment added");
      },
      async (currentSession) => {
        const detail = await readUserDetail(currentSession, selectedUserId);
        setSelectedUserDetail(detail);
        setAuditEntries(detail.audit);
      }
    );
  }

  async function updateSlackLink(shouldLink: boolean) {
    if (!session) {
      return;
    }

    await withRefresh(async () => {
      if (shouldLink) {
        const result = await linkSlack({
          baseUrl: config.appApiUrl,
          token: session.token,
          slackUserId
        });
        setNotice(
          result.verified
            ? `Slack account linked and verified${
                result.slackProfile?.displayName ? ` as ${result.slackProfile.displayName}` : ""
              }`
            : "Slack account linked (workspace verification unavailable)"
        );
      } else {
        await unlinkSlack({ baseUrl: config.appApiUrl, token: session.token });
        setNotice("Slack account unlinked");
      }
    });
  }

  async function linkSlackUsingEmail() {
    if (!session) {
      return;
    }

    await withRefresh(async () => {
      const result = await linkSlackByEmail({ baseUrl: config.appApiUrl, token: session.token });
      setSlackUserId(result.user.slackUserId ?? "");
      setNotice(
        `Slack account linked via workspace email lookup${
          result.slackProfile?.displayName ? ` as ${result.slackProfile.displayName}` : ""
        }`
      );
    });
  }

  async function saveNotificationPreferences() {
    if (!session) {
      return;
    }

    await withRefresh(async () => {
      const channels: Record<string, boolean> = {
        email: notificationPrefs.email,
        sms: notificationPrefs.sms
      };

      if (organizerView) {
        channels.slack = notificationPrefs.slack;
      }

      await patchMe({
        baseUrl: config.appApiUrl,
        token: session.token,
        body: {
          notificationPreferences: {
            channels
          }
        }
      });
      setNotice("Notification preferences saved");
    });
  }

  async function submitPresenterProfile(event: FormEvent) {
    event.preventDefault();
    if (!session || !presenterProfileForm.eventId) {
      return;
    }

    await withRefresh(async () => {
      await patchPresenterMeEvent({
        baseUrl: config.appApiUrl,
        token: session.token,
        eventId: presenterProfileForm.eventId,
        body: {
          programDisplayName: presenterProfileForm.programDisplayName,
          preferredPronouns: presenterProfileForm.preferredPronouns,
          bio: presenterProfileForm.bio,
          headshotUrl: presenterProfileForm.headshotUrl,
          socialLinks: {
            instagram: presenterProfileForm.instagram,
            bluesky: presenterProfileForm.bluesky,
            linkedin: presenterProfileForm.linkedin,
            website: presenterProfileForm.website
          },
          presentationUploadUrl: presenterProfileForm.presentationUploadUrl,
          externalPresentationUrl: presenterProfileForm.externalPresentationUrl,
          dietaryRestrictions: presenterProfileForm.dietaryRestrictions,
          rsvpBySession: presenterProfileForm.rsvpBySession,
          mailingListPreferences: {
            general: presenterProfileForm.mailingListGeneral,
            presenterAlumni: presenterProfileForm.mailingListPresenterAlumni
          },
          videoProofApproved: presenterProfileForm.videoProofApproved
        }
      });
      setNotice("Presenter materials updated");
    });
  }

  async function handlePresenterAssetUpload(assetKind: "headshot" | "presentation", file: File) {
    if (!session || !presenterProfileForm.eventId) {
      return;
    }

    setBusy(true);
    setError("");
    setNotice("");

    try {
      const uploaded = await uploadPresenterAsset({
        baseUrl: config.appApiUrl,
        token: session.token,
        eventId: presenterProfileForm.eventId,
        assetKind,
        file
      });

      setPresenterProfileForm((current) => ({
        ...current,
        headshotUrl: assetKind === "headshot" ? uploaded.assetUrl : current.headshotUrl,
        presentationUploadUrl:
          assetKind === "presentation" ? uploaded.assetUrl : current.presentationUploadUrl
      }));
      setNotice(`${assetKind === "headshot" ? "Headshot" : "Presentation"} uploaded`);
    } catch (value) {
      setError(value instanceof Error ? value.message : String(value));
    } finally {
      setBusy(false);
    }
  }

  async function handleExpenseReceiptUpload(file: File) {
    if (!session) {
      return;
    }

    setBusy(true);
    setError("");
    try {
      const uploaded = await uploadPresenterAsset({
        baseUrl: config.appApiUrl,
        token: session.token,
        eventId: expenseForm.eventId || organizerState.selectedEventId || "shared",
        assetKind: "receipt",
        file
      });
      setExpenseForm((current) => ({ ...current, receiptAssetUrl: uploaded.assetUrl }));
      setNotice("Receipt uploaded");
    } catch (value) {
      setError(value instanceof Error ? value.message : String(value));
    } finally {
      setBusy(false);
    }
  }

  async function submitExpense(event: FormEvent) {
    event.preventDefault();
    if (!session) {
      return;
    }

    await withRefresh(async () => {
      await createExpense({
        baseUrl: config.appApiUrl,
        token: session.token,
        body: {
          eventId: expenseForm.eventId || organizerState.selectedEventId || undefined,
          paidByUserId: expenseForm.paidByUserId || undefined,
          merchant: expenseForm.merchant || undefined,
          category: expenseForm.category || undefined,
          amountCents: Number(expenseForm.amountCents || 0),
          currency: expenseForm.currency,
          status: expenseForm.status,
          comment: expenseForm.comment || undefined,
          receiptAssetUrl: expenseForm.receiptAssetUrl || undefined,
          occurredAt: expenseForm.occurredAt || undefined
        }
      });
      setExpenseForm(initialExpenseForm);
      setNotice("Expense recorded");
    });
  }

  async function updateExpenseStatus(
    expenseId: string,
    status: ExpenseRecord["status"],
    transfer?: { toUserId: string; amountCents: number; note?: string }
  ) {
    if (!session) {
      return;
    }

    await withRefresh(async () => {
      await patchExpense({
        baseUrl: config.appApiUrl,
        token: session.token,
        expenseId,
        body: {
          status,
          transfer: transfer
            ? {
                fromUserId: undefined,
                toUserId: transfer.toUserId,
                amountCents: transfer.amountCents,
                note: transfer.note
              }
            : undefined
        }
      });
      setNotice(`Expense updated: ${expenseId}`);
    });
  }

  function openReimburseDraft(expense: ExpenseRecord) {
    setReimburseDrafts((current) => ({
      ...current,
      [expense.expenseId]: {
        toUserId: expense.paidByUserId ?? "",
        amountCents: String(expense.amountCents),
        note: ""
      }
    }));
  }

  function closeReimburseDraft(expenseId: string) {
    setReimburseDrafts((current) => {
      const next = { ...current };
      delete next[expenseId];
      return next;
    });
  }

  async function confirmReimbursement(expenseId: string) {
    const draft = reimburseDrafts[expenseId];
    if (!draft) {
      return;
    }

    await updateExpenseStatus(expenseId, "reimbursed", {
      toUserId: draft.toUserId,
      amountCents: Number(draft.amountCents || 0),
      note: draft.note || undefined
    });
    closeReimburseDraft(expenseId);
  }

  async function openPrivateAsset(value: string) {
    if (!session) {
      return;
    }

    setBusy(true);
    setError("");
    try {
      const result = await resolveAsset({
        baseUrl: config.appApiUrl,
        token: session.token,
        value
      });
      window.open(result.url, "_blank", "noopener,noreferrer");
    } catch (resolveError) {
      setError(resolveError instanceof Error ? resolveError.message : String(resolveError));
    } finally {
      setBusy(false);
    }
  }

  async function downloadExpenseExport(format: "csv" | "pdf") {
    if (!session) {
      return;
    }

    setBusy(true);
    setError("");
    try {
      const { blob, fileName } = await fetchExpenseExport({
        baseUrl: config.appApiUrl,
        token: session.token,
        format
      });
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = fileName;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      URL.revokeObjectURL(url);
      setNotice(`Downloaded ${fileName}`);
    } catch (downloadError) {
      setError(downloadError instanceof Error ? downloadError.message : String(downloadError));
    } finally {
      setBusy(false);
    }
  }

  function rosterOrder(presenters: PresenterOnEventRecord[]): PresenterOnEventRecord[] {
    return [...presenters].sort((left, right) => {
      const orderCompare = (left.orderIndex ?? "999").localeCompare(right.orderIndex ?? "999");
      return orderCompare !== 0 ? orderCompare : left.userId.localeCompare(right.userId);
    });
  }

  async function dropPresenterOn(targetUserId: string) {
    if (
      !session ||
      !organizerState.selectedEventId ||
      !organizerState.dashboard ||
      !dragPresenterId ||
      dragPresenterId === targetUserId
    ) {
      setDragPresenterId(null);
      return;
    }

    const ordered = rosterOrder(organizerState.dashboard.presenters).map(
      (presenter) => presenter.userId
    );
    const fromIndex = ordered.indexOf(dragPresenterId);
    const toIndex = ordered.indexOf(targetUserId);
    if (fromIndex === -1 || toIndex === -1) {
      setDragPresenterId(null);
      return;
    }

    ordered.splice(fromIndex, 1);
    ordered.splice(toIndex, 0, dragPresenterId);
    setDragPresenterId(null);

    await withRefresh(async () => {
      await reorderPresenters({
        baseUrl: config.appApiUrl,
        token: session.token,
        eventId: organizerState.selectedEventId,
        userIds: ordered
      });
      setNotice("Presenter order updated");
    });
  }

  function openPresenterDetail(presenter: PresenterOnEventRecord) {
    setPresenterDetailDrafts((current) => ({
      ...current,
      [presenter.userId]: {
        programDisplayName: presenter.programDisplayName ?? "",
        emceeNotes: presenter.emceeNotes ?? "",
        internalNotes: presenter.internalNotes ?? "",
        includeInProgram: presenter.includeInProgram
      }
    }));
  }

  function closePresenterDetail(userId: string) {
    setPresenterDetailDrafts((current) => {
      const next = { ...current };
      delete next[userId];
      return next;
    });
  }

  async function savePresenterDetail(userId: string) {
    const draft = presenterDetailDrafts[userId];
    if (!session || !organizerState.selectedEventId || !draft) {
      return;
    }

    await withRefresh(async () => {
      await patchPresenter({
        baseUrl: config.appApiUrl,
        token: session.token,
        eventId: organizerState.selectedEventId,
        userId,
        body: {
          programDisplayName: draft.programDisplayName,
          emceeNotes: draft.emceeNotes || undefined,
          internalNotes: draft.internalNotes || undefined,
          includeInProgram: draft.includeInProgram
        }
      });
      setNotice(`Presenter details saved for ${nameFor(userId)}`);
    });
    closePresenterDetail(userId);
  }

  async function actOnTask(taskId: string, action: "claim" | "complete" | "dismiss" | "snooze") {
    if (!session) {
      return;
    }

    await withRefresh(async () => {
      if (action === "claim") {
        await claimTask({ baseUrl: config.appApiUrl, token: session.token, taskId });
        setNotice("Task claimed");
      }
      if (action === "complete") {
        await completeTask({ baseUrl: config.appApiUrl, token: session.token, taskId });
        setNotice("Task completed");
      }
      if (action === "dismiss") {
        await dismissTask({ baseUrl: config.appApiUrl, token: session.token, taskId });
        setNotice("Task dismissed");
      }
      if (action === "snooze") {
        await patchTask({
          baseUrl: config.appApiUrl,
          token: session.token,
          taskId,
          body: { snoozeDays: 2 }
        });
        setNotice("Task snoozed for 2 days");
      }
    });
  }

  async function selectEvent(eventId: string) {
    if (!session) {
      return;
    }

    setOrganizerState((current) => ({ ...current, selectedEventId: eventId }));
    setBusy(true);
    setError("");
    try {
      const dashboardResponse = await getEventDashboard({
        baseUrl: config.appApiUrl,
        token: session.token,
        eventId
      });
      setOrganizerState((current) => ({
        ...current,
        selectedEventId: eventId,
        dashboard: dashboardResponse.dashboard
      }));
      setGrantForm((current) => ({ ...current, eventId }));
      setTaskForm((current) => ({ ...current, sourceEntityId: "" }));
      setPresenterUpdate((current) => ({ ...current, userId: "" }));
      setAuditQuery((current) =>
        current.entityType === "Event" ? { entityType: "Event", entityId: eventId } : current
      );
    } catch (value) {
      setError(value instanceof Error ? value.message : String(value));
    } finally {
      setBusy(false);
    }
  }

  async function sendPresenterInvite(userId: string) {
    if (!session || !organizerState.selectedEventId) {
      return;
    }

    await withRefresh(async () => {
      const result = await invitePresenter({
        baseUrl: config.appApiUrl,
        token: session.token,
        eventId: organizerState.selectedEventId,
        userId
      });
      setNotice(
        result.invitationSent
          ? `Presenter invited: ${nameFor(userId)}`
          : `Presenter invitation recorded: ${nameFor(userId)}`
      );
    });
  }

  async function updatePresenterRsvp(userId: string, sessionId: string, value: string) {
    if (!session || !organizerState.selectedEventId || !organizerState.dashboard) {
      return;
    }

    const presenter = organizerState.dashboard.presenters.find((entry) => entry.userId === userId);
    if (!presenter) {
      return;
    }

    await withRefresh(async () => {
      await patchPresenter({
        baseUrl: config.appApiUrl,
        token: session.token,
        eventId: organizerState.selectedEventId,
        userId,
        body: {
          rsvpBySession: {
            ...(presenter.rsvpBySession ?? {}),
            [sessionId]: value
          }
        }
      });
      setNotice(`Updated RSVP for ${nameFor(userId)}`);
    });
  }

  async function submitAuditLookup(event: FormEvent) {
    event.preventDefault();
    await loadAudit(auditQuery.entityType, auditQuery.entityId);
  }

  async function submitSponsor(event: FormEvent) {
    event.preventDefault();
    if (!session || !sponsorForm.name) {
      return;
    }

    await withRefresh(async () => {
      await createSponsor({
        baseUrl: config.appApiUrl,
        token: session.token,
        body: {
          name: sponsorForm.name,
          tier: sponsorForm.tier || undefined,
          url: sponsorForm.url || undefined,
          logoUrl: sponsorForm.logoUrl || undefined,
          blurb: sponsorForm.blurb || undefined
        }
      });
      setSponsorForm({ name: "", tier: "", url: "", logoUrl: "", blurb: "" });
      setNotice("Sponsor added");
    });
  }

  async function toggleSponsorActive(sponsor: SponsorRecord) {
    if (!session) {
      return;
    }

    await withRefresh(async () => {
      await patchSponsor({
        baseUrl: config.appApiUrl,
        token: session.token,
        sponsorId: sponsor.sponsorId,
        body: { active: !sponsor.active }
      });
      setNotice(`Sponsor ${sponsor.active ? "deactivated" : "activated"}: ${sponsor.name}`);
    });
  }

  async function removeSponsor(sponsor: SponsorRecord) {
    if (!session) {
      return;
    }

    await withRefresh(async () => {
      await deleteSponsor({
        baseUrl: config.appApiUrl,
        token: session.token,
        sponsorId: sponsor.sponsorId
      });
      setNotice(`Sponsor removed: ${sponsor.name}`);
    });
  }

  function selectSitePage(pageId: string) {
    const existing = sitePages.find((page) => page.pageId === pageId);
    setSitePageForm({
      pageId,
      title: existing?.title ?? "",
      bodyHtml: existing?.bodyHtml ?? "",
      heroImageUrl: existing?.heroImageUrl ?? "",
      published: existing?.published ?? false
    });
  }

  async function submitSitePage(event: FormEvent) {
    event.preventDefault();
    if (!session) {
      return;
    }

    await withRefresh(async () => {
      await putSitePage({
        baseUrl: config.appApiUrl,
        token: session.token,
        pageId: sitePageForm.pageId,
        body: {
          title: sitePageForm.title || undefined,
          bodyHtml: sitePageForm.bodyHtml,
          heroImageUrl: sitePageForm.heroImageUrl || undefined,
          published: sitePageForm.published
        }
      });
      setNotice(`Site page saved: ${sitePageForm.pageId}`);
    });
  }

  function effectiveProgramDraft() {
    const event = organizerState.dashboard?.event;
    return (
      programDraft ?? {
        publicDescription: event?.publicDescription ?? "",
        ticketUrl: event?.ticketUrl ?? "",
        posterImageUrl: event?.posterImageUrl ?? ""
      }
    );
  }

  async function saveProgramDetails() {
    if (!session || !organizerState.selectedEventId) {
      return;
    }

    const draft = effectiveProgramDraft();
    await withRefresh(async () => {
      await patchEvent({
        baseUrl: config.appApiUrl,
        token: session.token,
        eventId: organizerState.selectedEventId,
        body: {
          publicDescription: draft.publicDescription || undefined,
          ticketUrl: draft.ticketUrl || undefined,
          posterImageUrl: draft.posterImageUrl || undefined
        }
      });
      setNotice("Public program details saved");
    });
    setProgramDraft(null);
  }

  async function setProgramPublished(published: boolean) {
    if (!session || !organizerState.selectedEventId) {
      return;
    }

    await withRefresh(async () => {
      await patchEvent({
        baseUrl: config.appApiUrl,
        token: session.token,
        eventId: organizerState.selectedEventId,
        body: { programPublished: published }
      });
      setNotice(published ? "Program published to public site" : "Program unpublished");
    });
  }

  async function handlePosterUpload(file: File) {
    if (!session || !organizerState.selectedEventId) {
      return;
    }

    setBusy(true);
    setError("");
    try {
      const uploaded = await uploadPresenterAsset({
        baseUrl: config.appApiUrl,
        token: session.token,
        eventId: organizerState.selectedEventId,
        assetKind: "poster",
        file
      });
      setProgramDraft({ ...effectiveProgramDraft(), posterImageUrl: uploaded.assetUrl });
      setNotice("Poster uploaded; save program details to apply");
    } catch (uploadError) {
      setError(uploadError instanceof Error ? uploadError.message : String(uploadError));
    } finally {
      setBusy(false);
    }
  }

  async function createPresenterTemplate(userId: string) {
    if (!session || !organizerState.selectedEventId) {
      return;
    }

    await withRefresh(async () => {
      const result = await provisionPresenterTemplate({
        baseUrl: config.appApiUrl,
        token: session.token,
        eventId: organizerState.selectedEventId,
        userId
      });
      setNotice(
        result.notificationQueued
          ? `PowerPoint template created and presenter notified: ${
              result.presenter.oneDriveTemplateFileName ?? nameFor(userId)
            }`
          : `PowerPoint template created (notification will follow once the presenter is onboarded): ${
              result.presenter.oneDriveTemplateFileName ?? nameFor(userId)
            }`
      );
    });
  }

  async function retryMailchimpSync(userId: string) {
    if (!session || !organizerState.selectedEventId) {
      return;
    }

    await withRefresh(async () => {
      const result = await syncPresenterMailchimp({
        baseUrl: config.appApiUrl,
        token: session.token,
        eventId: organizerState.selectedEventId,
        userId
      });
      if (result.skippedReason) {
        setNotice(`Mailchimp sync skipped: ${result.skippedReason}`);
      } else if (result.presenter.mailingListPreferences?.lastError) {
        setNotice(`Mailchimp sync failed: ${result.presenter.mailingListPreferences.lastError}`);
      } else {
        setNotice(`Mailchimp sync completed for ${nameFor(userId)}`);
      }
    });
  }

  async function loadRehearsalSummaries() {
    if (!session || !organizerState.selectedEventId) {
      return;
    }

    await withRefresh(async () => {
      const response = await getRehearsalSummaries({
        baseUrl: config.appApiUrl,
        token: session.token,
        eventId: organizerState.selectedEventId
      });
      setRehearsalSummaries(response.summaries);
      setNotice(
        response.summaries.length > 0
          ? "Loaded rehearsal summary preview"
          : "No rehearsal sessions to summarize"
      );
    });
  }

  async function queueRehearsalSummaryNow(sessionId?: string) {
    if (!session || !organizerState.selectedEventId) {
      return;
    }

    await withRefresh(async () => {
      const result = await queueRehearsalSummaries({
        baseUrl: config.appApiUrl,
        token: session.token,
        eventId: organizerState.selectedEventId,
        sessionIds: sessionId ? [sessionId] : undefined
      });
      setNotice(
        `Queued ${result.queuedNotificationCount} rehearsal summary notification(s) across ${result.processedSessionCount} session(s)`
      );
    });
  }

  const organizerView = isOrganizer(session, me);
  const presenterView = isPresenter(me);
  const selectedPresenterEvent = presenterState.events.find(
    ({ event }) => event.eventId === presenterProfileForm.eventId
  );
  const directoryUsers = organizerState.users.filter((user) => user.status !== "archived");
  const filteredUsers = directoryUsers.filter((user) => {
    if (!userSearch.trim()) {
      return true;
    }

    const search = userSearch.trim().toLowerCase();
    return (
      user.displayName.toLowerCase().includes(search) ||
      user.email?.toLowerCase().includes(search) ||
      false
    );
  });
  const grantRoles = availableRoles(grantForm.kind);
  const showSignInForm = !restoringSession && (!session || authStep !== "sign_in");

  return (
    <main className="page app-shell">
      <section className="hero">
        <h1>PechaKucha Night Operations</h1>
        <p>Event planning, presenter coordination, and task tracking in one internal workspace.</p>
      </section>

      <section className="card auth-card" id="sign-in">
        <div className="section-head">
          <div>
            <h2>{session ? "Account" : "Sign In"}</h2>
            <p className="meta">Use Cognito to access organizer and presenter workflows.</p>
          </div>
          <p className="meta">{status}</p>
        </div>

        {showSignInForm ? (
          <form onSubmit={submitSignInForm}>
            <div className="auth-grid">
              <label>
                Email
                <input value={username} onChange={(event) => setUsername(event.target.value)} />
              </label>
              {authStep === "email_code_required" ? (
                <label>
                  Email Code
                  <input value={emailCode} onChange={(event) => setEmailCode(event.target.value)} />
                </label>
              ) : authStep === "password_reset_required" ? (
                <>
                  <label>
                    Email Code
                    <input
                      value={passwordResetCode}
                      onChange={(event) => setPasswordResetCode(event.target.value)}
                    />
                  </label>
                  <label>
                    New Password
                    <input
                      type="password"
                      value={passwordResetNewPassword}
                      onChange={(event) => setPasswordResetNewPassword(event.target.value)}
                    />
                  </label>
                </>
              ) : (
                <label>
                  {authStep === "new_password_required" ? "Temporary Password" : "Password"}
                  <input
                    type="password"
                    value={password}
                    onChange={(event) => setPassword(event.target.value)}
                  />
                </label>
              )}
            </div>

            <div className="row">
              {authStep === "email_code_required" ? (
                <button type="submit" disabled={busy || !emailCode.trim()}>
                  Confirm Code
                </button>
              ) : authStep === "password_reset_required" ? (
                <button
                  type="submit"
                  disabled={busy || !passwordResetCode.trim() || !passwordResetNewPassword}
                >
                  Save Password
                </button>
              ) : (
                <>
                  <button
                    type={authStep === "new_password_required" ? "button" : "submit"}
                    onClick={authStep === "new_password_required" ? handleSignIn : undefined}
                    disabled={busy || !password}
                  >
                    Sign In
                  </button>
                  <button
                    type="button"
                    className="secondary"
                    onClick={handleEmailCodeSignIn}
                    disabled={busy}
                  >
                    Email Me a Code
                  </button>
                </>
              )}
            </div>

            {authStep === "new_password_required" ? (
              <div className="stack meta-block">
                <p className="meta">
                  This invited account needs a permanent password before continuing.
                </p>
                <label>
                  New Password
                  <input
                    type="password"
                    value={newPassword}
                    onChange={(event) => setNewPassword(event.target.value)}
                  />
                </label>
                <div className="row">
                  <button type="submit" disabled={busy || !newPassword}>
                    Set New Password
                  </button>
                </div>
              </div>
            ) : null}

            {authStep === "email_code_required" ? (
              <div className="stack meta-block">
                <p className="meta">
                  Enter the one-time code from your email. Organizers and admins can still use
                  password sign-in.
                </p>
                <div className="row">
                  <button
                    type="button"
                    className="secondary"
                    onClick={handleEmailCodeSignIn}
                    disabled={busy}
                  >
                    Resend Code
                  </button>
                  <button
                    type="button"
                    className="secondary"
                    onClick={() => setAuthStep("sign_in")}
                    disabled={busy}
                  >
                    Use Password Instead
                  </button>
                </div>
              </div>
            ) : null}

            {authStep === "password_reset_required" ? (
              <div className="stack meta-block">
                <p className="meta">
                  Use the email code to create or reset your password. Email-code sign-in remains
                  available after this.
                </p>
                <div className="row">
                  <button
                    type="button"
                    className="secondary"
                    onClick={handleRequestPasswordReset}
                    disabled={busy}
                  >
                    Resend Password Email
                  </button>
                  <button
                    type="button"
                    className="secondary"
                    onClick={() => setAuthStep("sign_in")}
                    disabled={busy}
                  >
                    Back to Sign In
                  </button>
                </div>
              </div>
            ) : null}

            {authStep === "sign_in" ? (
              <div className="row">
                <button
                  type="button"
                  className="secondary"
                  onClick={handleRequestPasswordReset}
                  disabled={busy}
                >
                  Create or Reset Password
                </button>
              </div>
            ) : null}
          </form>
        ) : null}

        {session ? (
          <div className="row">
            <button className="secondary" onClick={handleSignOut} disabled={busy}>
              Sign Out
            </button>
          </div>
        ) : null}

        {me ? (
          <div className="meta-block">
            <p>
              Signed in as <strong>{me.user.displayName}</strong>
            </p>
            <div className="pill-row">
              {me.grants.map((grant) => (
                <span className="pill" key={grant.grantId}>
                  {grant.kind}:{grant.role}
                  {grant.eventId ? `:${grant.eventId}` : ""}
                </span>
              ))}
            </div>
          </div>
        ) : null}
      </section>

      {me ? (
        <section className="card">
          <div className="section-head">
            <div>
              <h2>My Profile</h2>
              <p className="meta">Slack linking, profile metadata, and password management.</p>
            </div>
          </div>

          <div className="auth-grid">
            <label>
              Display Name
              <input value={profileName} onChange={(event) => setProfileName(event.target.value)} />
            </label>
            <label>
              Phone
              <input
                type="tel"
                value={profilePhone}
                onChange={(event) => setProfilePhone(event.target.value)}
              />
            </label>
            <label>
              Slack Member ID or Mention
              <input
                value={slackUserId}
                onChange={(event) => setSlackUserId(event.target.value)}
                placeholder="U123ABC or <@U123ABC>"
                disabled={!organizerView}
              />
            </label>
          </div>

          {!organizerView ? (
            <p className="meta">Slack linking is only available for organizer/admin accounts.</p>
          ) : (
            <p className="meta">
              Paste a Slack mention or member ID to link the correct organizer account for
              reminders.
            </p>
          )}

          <div className="row">
            <button onClick={saveProfile} disabled={busy || !profileName.trim()}>
              Save Profile
            </button>
            <button
              onClick={() => updateSlackLink(true)}
              disabled={!session || busy || !slackUserId || !organizerView}
            >
              Link Slack
            </button>
            <button
              className="secondary"
              onClick={linkSlackUsingEmail}
              disabled={!session || busy || !organizerView}
            >
              Find My Slack by Email
            </button>
            <button
              className="secondary"
              onClick={() => updateSlackLink(false)}
              disabled={!session || busy || !organizerView}
            >
              Unlink Slack
            </button>
            <button
              className="secondary"
              onClick={() => setShowChangePassword((current) => !current)}
              disabled={!session || busy}
            >
              {showChangePassword ? "Hide Password Form" : "Change Password"}
            </button>
            <button className="secondary" onClick={handleRequestPasswordReset} disabled={busy}>
              Email Me a Password Link
            </button>
          </div>

          <div className="stack meta-block">
            <h3>Notification Preferences</h3>
            <div className="row">
              <label className="checkbox-row">
                <input
                  type="checkbox"
                  checked={notificationPrefs.email}
                  onChange={(event) =>
                    setNotificationPrefs((current) => ({ ...current, email: event.target.checked }))
                  }
                />
                Email reminders
              </label>
              <label className="checkbox-row">
                <input
                  type="checkbox"
                  checked={Boolean(me.user.phoneConfirmedAt) && notificationPrefs.sms}
                  disabled={!me.user.phoneConfirmedAt}
                  onChange={(event) =>
                    setNotificationPrefs((current) => ({ ...current, sms: event.target.checked }))
                  }
                />
                SMS reminders{me.user.phoneConfirmedAt ? "" : " (needs a confirmed phone number)"}
              </label>
              {organizerView ? (
                <label className="checkbox-row">
                  <input
                    type="checkbox"
                    checked={notificationPrefs.slack}
                    onChange={(event) =>
                      setNotificationPrefs((current) => ({
                        ...current,
                        slack: event.target.checked
                      }))
                    }
                  />
                  Slack reminders
                </label>
              ) : null}
            </div>
            <div className="row">
              <button className="secondary" onClick={saveNotificationPreferences} disabled={busy}>
                Save Notification Preferences
              </button>
            </div>
          </div>

          {showChangePassword ? (
            <div className="stack meta-block">
              <label>
                Current Password
                <input
                  type="password"
                  value={currentPassword}
                  onChange={(event) => setCurrentPassword(event.target.value)}
                />
              </label>
              <label>
                New Password
                <input
                  type="password"
                  value={changePasswordNext}
                  onChange={(event) => setChangePasswordNext(event.target.value)}
                />
              </label>
              <div className="row">
                <button
                  onClick={handleChangePassword}
                  disabled={busy || !currentPassword || !changePasswordNext}
                >
                  Update Password
                </button>
              </div>
            </div>
          ) : null}
        </section>
      ) : null}

      {organizerView ? (
        <>
          <section className="grid layout-two">
            <section className="card">
              <div className="section-head">
                <div>
                  <h2>Events</h2>
                  <p className="meta">Create events and inspect the live dashboard partition.</p>
                </div>
              </div>

              <form className="stack" onSubmit={submitEvent}>
                <label>
                  Slug
                  <input
                    value={eventForm.slug}
                    onChange={(event) =>
                      setEventForm((current) => ({ ...current, slug: event.target.value }))
                    }
                  />
                </label>
                <label>
                  Name
                  <input
                    value={eventForm.name}
                    onChange={(event) =>
                      setEventForm((current) => ({ ...current, name: event.target.value }))
                    }
                  />
                </label>
                <div className="split-two">
                  <label>
                    Date
                    <input
                      value={eventForm.date}
                      onChange={(event) =>
                        setEventForm((current) => ({ ...current, date: event.target.value }))
                      }
                      placeholder="2026-09-01T00:00:00.000Z"
                    />
                  </label>
                  <label>
                    Venue
                    <input
                      value={eventForm.venueName}
                      onChange={(event) =>
                        setEventForm((current) => ({ ...current, venueName: event.target.value }))
                      }
                    />
                  </label>
                </div>
                <div className="split-two">
                  <label>
                    Volume Number
                    <input
                      value={eventForm.volumeNumber}
                      onChange={(event) =>
                        setEventForm((current) => ({
                          ...current,
                          volumeNumber: event.target.value
                        }))
                      }
                    />
                  </label>
                  <label className="checkbox-row">
                    <input
                      type="checkbox"
                      checked={eventForm.isVolume}
                      onChange={(event) =>
                        setEventForm((current) => ({ ...current, isVolume: event.target.checked }))
                      }
                    />
                    Numbered volume
                  </label>
                </div>
                <button type="submit" disabled={!session || busy}>
                  Create Event
                </button>
              </form>

              <div className="list-block">
                {organizerState.events.map((event) => (
                  <button
                    key={event.eventId}
                    className={`list-item ${organizerState.selectedEventId === event.eventId ? "active" : ""}`}
                    onClick={() => selectEvent(event.eventId)}
                  >
                    <span>{event.name}</span>
                    <span className="meta">
                      {event.slug} · {event.status}
                    </span>
                  </button>
                ))}
              </div>
            </section>

            <section className="card wide-panel">
              <div className="section-head">
                <div>
                  <h2>Organizer Dashboard</h2>
                  <p className="meta">
                    Tasks, presenter pipeline, sessions, and actions for the selected event.
                  </p>
                </div>
              </div>

              {organizerState.dashboard ? (
                <>
                  <div className="stats-grid">
                    <article className="stat-card">
                      <span className="meta">Selected Event</span>
                      <strong>{organizerState.dashboard.event.name}</strong>
                      <span className="meta">
                        {prettyDate(organizerState.dashboard.event.date)}
                      </span>
                    </article>
                    <article className="stat-card">
                      <span className="meta">Presenter Counts</span>
                      <strong>{JSON.stringify(organizerState.dashboard.presenterCounts)}</strong>
                    </article>
                    <article className="stat-card">
                      <span className="meta">Task Counts</span>
                      <strong>{JSON.stringify(organizerState.dashboard.taskCounts)}</strong>
                    </article>
                    <article className="stat-card">
                      <span className="meta">Rehearsal Attendance</span>
                      <strong>
                        {
                          organizerState.dashboard.presenters.filter((presenter) =>
                            Object.values(presenter.rsvpBySession ?? {}).includes("yes")
                          ).length
                        }
                      </strong>
                    </article>
                  </div>

                  <div className="panel-grid">
                    <form className="card inset-card stack" onSubmit={submitTask}>
                      <h3>Add Task</h3>
                      <label>
                        Title
                        <input
                          value={taskForm.title}
                          onChange={(event) =>
                            setTaskForm((current) => ({ ...current, title: event.target.value }))
                          }
                        />
                      </label>
                      <label>
                        Due Date
                        <input
                          value={taskForm.dueDate}
                          onChange={(event) =>
                            setTaskForm((current) => ({ ...current, dueDate: event.target.value }))
                          }
                          placeholder="2026-08-18T00:00:00.000Z"
                        />
                      </label>
                      <label>
                        Assignment Mode
                        <select
                          value={taskForm.assignmentMode}
                          onChange={(event) =>
                            setTaskForm((current) => ({
                              ...current,
                              assignmentMode: event.target.value
                            }))
                          }
                        >
                          <option value="assigned">assigned</option>
                          <option value="claimable">claimable</option>
                        </select>
                      </label>
                      <label>
                        Source Entity Type
                        <select
                          value={taskForm.sourceEntityType}
                          onChange={(event) =>
                            setTaskForm((current) => ({
                              ...current,
                              sourceEntityType: event.target
                                .value as typeof current.sourceEntityType,
                              sourceEntityId: ""
                            }))
                          }
                        >
                          <option value="">none</option>
                          <option value="Session">session</option>
                          <option value="PresenterOnEvent">presenter on event</option>
                        </select>
                      </label>
                      {taskForm.sourceEntityType ? (
                        <label>
                          {taskForm.sourceEntityType === "Session"
                            ? "Source Session"
                            : "Source Presenter"}
                          <select
                            value={taskForm.sourceEntityId}
                            onChange={(event) =>
                              setTaskForm((current) => ({
                                ...current,
                                sourceEntityId: event.target.value
                              }))
                            }
                          >
                            <option value="">Select...</option>
                            {taskForm.sourceEntityType === "Session"
                              ? organizerState.dashboard.sessions.map((sessionRecord) => (
                                  <option
                                    key={sessionRecord.sessionId}
                                    value={sessionRecord.sessionId}
                                  >
                                    {prettySessionLabel(sessionRecord)}
                                  </option>
                                ))
                              : organizerState.dashboard.presenters.map(({ eventId, userId }) => (
                                  <option key={userId} value={`${eventId}:${userId}`}>
                                    {nameFor(userId)}
                                  </option>
                                ))}
                          </select>
                        </label>
                      ) : null}
                      <label>
                        Target Section Anchor
                        <select
                          value={taskForm.targetAnchor}
                          onChange={(event) =>
                            setTaskForm((current) => ({
                              ...current,
                              targetAnchor: event.target.value
                            }))
                          }
                        >
                          <option value="">none</option>
                          <option value="profile">profile</option>
                          <option value="rsvp">rsvp</option>
                          <option value="presentation-tips">presentation-tips</option>
                        </select>
                      </label>
                      <button type="submit" disabled={busy}>
                        Create Task
                      </button>
                    </form>

                    <form className="card inset-card stack" onSubmit={submitPresenter}>
                      <h3>Add Presenter</h3>
                      <label>
                        Email
                        <input
                          value={presenterForm.email}
                          onChange={(event) =>
                            setPresenterForm((current) => ({
                              ...current,
                              email: event.target.value
                            }))
                          }
                        />
                      </label>
                      <label>
                        Display Name
                        <input
                          value={presenterForm.displayName}
                          onChange={(event) =>
                            setPresenterForm((current) => ({
                              ...current,
                              displayName: event.target.value
                            }))
                          }
                        />
                      </label>
                      <label>
                        Pipeline Status
                        <select
                          value={presenterForm.pipelineStatus}
                          onChange={(event) =>
                            setPresenterForm((current) => ({
                              ...current,
                              pipelineStatus: event.target.value
                            }))
                          }
                        >
                          <option value="prospective">prospective</option>
                          <option value="invited">invited</option>
                          <option value="confirmed">confirmed</option>
                        </select>
                      </label>
                      <button type="submit" disabled={busy}>
                        Attach Presenter
                      </button>
                    </form>

                    <form className="card inset-card stack" onSubmit={submitPresenterUpdate}>
                      <h3>Advance Presenter</h3>
                      <label>
                        Presenter
                        <select
                          value={presenterUpdate.userId}
                          onChange={(event) =>
                            setPresenterUpdate((current) => ({
                              ...current,
                              userId: event.target.value
                            }))
                          }
                        >
                          <option value="">Select...</option>
                          {organizerState.dashboard.presenters.map(({ userId }) => (
                            <option key={userId} value={userId}>
                              {nameFor(userId)}
                            </option>
                          ))}
                        </select>
                      </label>
                      <label>
                        New Pipeline Status
                        <select
                          value={presenterUpdate.pipelineStatus}
                          onChange={(event) =>
                            setPresenterUpdate((current) => ({
                              ...current,
                              pipelineStatus: event.target.value
                            }))
                          }
                        >
                          <option value="invited">invited</option>
                          <option value="confirmed">confirmed</option>
                          <option value="declined">declined</option>
                          <option value="withdrew">withdrew</option>
                        </select>
                      </label>
                      <button type="submit" disabled={busy}>
                        Update Presenter
                      </button>
                    </form>

                    <form className="card inset-card stack" onSubmit={submitSession}>
                      <h3>{sessionForm.sessionId ? "Edit Session" : "Add Session"}</h3>
                      <label>
                        Kind
                        <select
                          value={sessionForm.kind}
                          onChange={(event) =>
                            setSessionForm((current) => ({ ...current, kind: event.target.value }))
                          }
                        >
                          <option value="rehearsal_1">rehearsal_1</option>
                          <option value="rehearsal_2">rehearsal_2</option>
                          <option value="rehearsal_3">rehearsal_3</option>
                          <option value="event">event</option>
                          <option value="debrief">debrief</option>
                          <option value="custom">custom</option>
                        </select>
                      </label>
                      <label>
                        Date
                        <input
                          value={sessionForm.date}
                          onChange={(event) =>
                            setSessionForm((current) => ({ ...current, date: event.target.value }))
                          }
                          placeholder="2026-08-15T18:00:00.000Z"
                        />
                      </label>
                      <div className="split-two">
                        <label>
                          Start Time
                          <input
                            value={sessionForm.startTime}
                            onChange={(event) =>
                              setSessionForm((current) => ({
                                ...current,
                                startTime: event.target.value
                              }))
                            }
                          />
                        </label>
                        <label>
                          End Time
                          <input
                            value={sessionForm.endTime}
                            onChange={(event) =>
                              setSessionForm((current) => ({
                                ...current,
                                endTime: event.target.value
                              }))
                            }
                          />
                        </label>
                      </div>
                      <label>
                        Venue Override
                        <input
                          value={sessionForm.venueOverride}
                          onChange={(event) =>
                            setSessionForm((current) => ({
                              ...current,
                              venueOverride: event.target.value
                            }))
                          }
                        />
                      </label>
                      <label className="checkbox-row">
                        <input
                          type="checkbox"
                          checked={sessionForm.isVirtual}
                          onChange={(event) =>
                            setSessionForm((current) => ({
                              ...current,
                              isVirtual: event.target.checked
                            }))
                          }
                        />
                        Virtual session
                      </label>
                      <label>
                        Meeting URL
                        <input
                          value={sessionForm.meetingUrl}
                          onChange={(event) =>
                            setSessionForm((current) => ({
                              ...current,
                              meetingUrl: event.target.value
                            }))
                          }
                        />
                      </label>
                      {sessionForm.kind.startsWith("rehearsal") ? (
                        <label>
                          Presenter RSVP Task Due Date
                          <input
                            value={sessionForm.presenterRsvpDeadline}
                            onChange={(event) =>
                              setSessionForm((current) => ({
                                ...current,
                                presenterRsvpDeadline: event.target.value
                              }))
                            }
                            placeholder="2026-08-15T00:00:00.000Z"
                          />
                        </label>
                      ) : null}
                      <label>
                        Notes
                        <textarea
                          value={sessionForm.notes}
                          onChange={(event) =>
                            setSessionForm((current) => ({ ...current, notes: event.target.value }))
                          }
                        />
                      </label>
                      <div className="row">
                        <button type="submit" disabled={busy}>
                          {sessionForm.sessionId ? "Update Session" : "Create Session"}
                        </button>
                        {sessionForm.sessionId ? (
                          <button
                            className="secondary"
                            type="button"
                            onClick={() => setSessionForm(initialSessionForm)}
                          >
                            Clear
                          </button>
                        ) : null}
                      </div>
                    </form>
                  </div>

                  <div className="panel-grid">
                    <section className="card inset-card">
                      <h3>Presenter Roster</h3>
                      <p className="meta">Drag rows to set the program running order.</p>
                      <div className="table-wrap">
                        <table>
                          <thead>
                            <tr>
                              <th>Order</th>
                              <th>User</th>
                              <th>Status</th>
                              <th>Bio</th>
                              <th>Photo</th>
                              <th>Mailchimp</th>
                              <th>Actions</th>
                            </tr>
                          </thead>
                          <tbody>
                            {rosterOrder(organizerState.dashboard.presenters).map((presenter) => (
                              <tr
                                key={`${presenter.eventId}:${presenter.userId}`}
                                draggable
                                onDragStart={() => setDragPresenterId(presenter.userId)}
                                onDragOver={(event) => event.preventDefault()}
                                onDrop={() => void dropPresenterOn(presenter.userId)}
                                className={
                                  dragPresenterId === presenter.userId ? "dragging" : undefined
                                }
                                data-testid={`roster-row-${presenter.userId}`}
                              >
                                <td>
                                  <span className="drag-handle" title="Drag to reorder">
                                    ::
                                  </span>{" "}
                                  {presenter.orderIndex ?? "-"}
                                </td>
                                <td>{nameFor(presenter.userId)}</td>
                                <td>{presenter.pipelineStatus}</td>
                                <td>
                                  {presenter.bio ? (
                                    <div
                                      className="rich-preview compact-preview"
                                      dangerouslySetInnerHTML={{
                                        __html: sanitizeBioHtml(presenter.bio)
                                      }}
                                    />
                                  ) : (
                                    <span className="meta">missing</span>
                                  )}
                                  <InlineTaskList
                                    tasks={relatedTasks(
                                      organizerState.dashboard?.tasks,
                                      "PresenterOnEvent",
                                      `${presenter.eventId}:${presenter.userId}`
                                    )}
                                    empty=""
                                    prettyDate={prettyDate}
                                  />
                                </td>
                                <td>{presenter.photoSubmittedAt ? "submitted" : "missing"}</td>
                                <td>
                                  {!presenter.mailingListPreferences ? (
                                    <span className="meta">no opt-ins</span>
                                  ) : (
                                    <div className="stack">
                                      {presenter.mailingListPreferences.lastError ? (
                                        <span
                                          className="meta error-text"
                                          title={presenter.mailingListPreferences.lastError}
                                        >
                                          sync error
                                        </span>
                                      ) : presenter.mailingListPreferences.syncedAt ? (
                                        <span className="meta">
                                          synced{" "}
                                          {prettyDate(presenter.mailingListPreferences.syncedAt)}
                                        </span>
                                      ) : (
                                        <span className="meta">not synced</span>
                                      )}
                                      <button
                                        className="secondary"
                                        onClick={() => void retryMailchimpSync(presenter.userId)}
                                        disabled={busy}
                                      >
                                        Retry Sync
                                      </button>
                                    </div>
                                  )}
                                </td>
                                <td>
                                  <div className="stack">
                                    {canInvitePresenter(presenter) ? (
                                      <button
                                        className="secondary"
                                        onClick={() => sendPresenterInvite(presenter.userId)}
                                      >
                                        {presenter.pipelineStatus === "invited"
                                          ? "Resend Invite"
                                          : "Send Invite"}
                                      </button>
                                    ) : null}
                                    <button
                                      className="secondary"
                                      onClick={() =>
                                        presenterDetailDrafts[presenter.userId]
                                          ? closePresenterDetail(presenter.userId)
                                          : openPresenterDetail(presenter)
                                      }
                                    >
                                      {presenterDetailDrafts[presenter.userId]
                                        ? "Hide Details"
                                        : "Details"}
                                    </button>
                                    <button
                                      className="secondary"
                                      onClick={() => void createPresenterTemplate(presenter.userId)}
                                      disabled={busy}
                                    >
                                      {presenter.oneDriveTemplateUrl
                                        ? "Recreate PPT Template"
                                        : "Create PPT Template"}
                                    </button>
                                    {presenter.oneDriveTemplateUrl ? (
                                      <a
                                        href={presenter.oneDriveTemplateUrl}
                                        target="_blank"
                                        rel="noreferrer"
                                        title={presenter.oneDriveTemplateFileName}
                                      >
                                        Open PPT template
                                      </a>
                                    ) : null}
                                  </div>
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>

                      {Object.keys(presenterDetailDrafts).map((userId) => {
                        const draft = presenterDetailDrafts[userId];
                        if (!draft) {
                          return null;
                        }

                        return (
                          <div key={`detail:${userId}`} className="card inset-card stack">
                            <h4>Presenter Details: {nameFor(userId)}</h4>
                            <div className="auth-grid">
                              <label>
                                Program Display Name
                                <input
                                  placeholder={nameFor(userId)}
                                  value={draft.programDisplayName}
                                  onChange={(event) =>
                                    setPresenterDetailDrafts((current) => ({
                                      ...current,
                                      [userId]: {
                                        ...current[userId]!,
                                        programDisplayName: event.target.value
                                      }
                                    }))
                                  }
                                />
                              </label>
                              <label className="checkbox-label">
                                <input
                                  type="checkbox"
                                  checked={draft.includeInProgram}
                                  onChange={(event) =>
                                    setPresenterDetailDrafts((current) => ({
                                      ...current,
                                      [userId]: {
                                        ...current[userId]!,
                                        includeInProgram: event.target.checked
                                      }
                                    }))
                                  }
                                />
                                Include in public program
                              </label>
                            </div>
                            <label>
                              Emcee Notes
                              <textarea
                                value={draft.emceeNotes}
                                onChange={(event) =>
                                  setPresenterDetailDrafts((current) => ({
                                    ...current,
                                    [userId]: {
                                      ...current[userId]!,
                                      emceeNotes: event.target.value
                                    }
                                  }))
                                }
                              />
                            </label>
                            <label>
                              Internal Notes
                              <textarea
                                value={draft.internalNotes}
                                onChange={(event) =>
                                  setPresenterDetailDrafts((current) => ({
                                    ...current,
                                    [userId]: {
                                      ...current[userId]!,
                                      internalNotes: event.target.value
                                    }
                                  }))
                                }
                              />
                            </label>
                            <div className="row">
                              <button
                                onClick={() => void savePresenterDetail(userId)}
                                disabled={busy}
                              >
                                Save Details
                              </button>
                              <button
                                className="secondary"
                                onClick={() => closePresenterDetail(userId)}
                              >
                                Cancel
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </section>

                    <section className="card inset-card wide">
                      <h3>Rehearsal Logistics</h3>
                      {(() => {
                        const rehearsalSessions = organizerState.dashboard.sessions.filter(
                          (session) => session.kind.startsWith("rehearsal")
                        );

                        if (rehearsalSessions.length === 0) {
                          return <p className="meta">No rehearsal sessions scheduled yet.</p>;
                        }

                        const yesPresenters = organizerState.dashboard.presenters.filter(
                          (presenter) =>
                            rehearsalSessions.some(
                              (session) => presenter.rsvpBySession?.[session.sessionId] === "yes"
                            )
                        );
                        const dietaryCounts = yesPresenters.reduce<Record<string, number>>(
                          (counts, presenter) => {
                            const key = presenter.dietaryRestrictions?.trim() || "none listed";
                            counts[key] = (counts[key] ?? 0) + 1;
                            return counts;
                          },
                          {}
                        );

                        return (
                          <div className="stack">
                            <p className="meta">
                              Attending at least one rehearsal: {yesPresenters.length}
                            </p>
                            <p className="meta">
                              Dietary rollup:{" "}
                              {Object.entries(dietaryCounts)
                                .map(([label, count]) => `${label} (${count})`)
                                .join(", ")}
                            </p>
                            <div className="table-wrap">
                              <table>
                                <thead>
                                  <tr>
                                    <th>Presenter</th>
                                    {rehearsalSessions.map((session) => (
                                      <th key={session.sessionId}>{session.kind}</th>
                                    ))}
                                    <th>Dietary</th>
                                  </tr>
                                </thead>
                                <tbody>
                                  {organizerState.dashboard.presenters.map((presenter) => (
                                    <tr key={`logistics:${presenter.userId}`}>
                                      <td>{nameFor(presenter.userId)}</td>
                                      {rehearsalSessions.map((session) => (
                                        <td key={`${presenter.userId}:${session.sessionId}`}>
                                          <select
                                            value={
                                              presenter.rsvpBySession?.[session.sessionId] ?? ""
                                            }
                                            onChange={(event) =>
                                              void updatePresenterRsvp(
                                                presenter.userId,
                                                session.sessionId,
                                                event.target.value
                                              )
                                            }
                                          >
                                            <option value="">-</option>
                                            <option value="yes">yes</option>
                                            <option value="no">no</option>
                                            <option value="maybe">maybe</option>
                                          </select>
                                        </td>
                                      ))}
                                      <td>{presenter.dietaryRestrictions ?? "-"}</td>
                                    </tr>
                                  ))}
                                </tbody>
                              </table>
                            </div>

                            <div className="stack">
                              <h4>Slack Summaries</h4>
                              <div className="row">
                                <button
                                  className="secondary"
                                  onClick={() => void loadRehearsalSummaries()}
                                  disabled={busy}
                                >
                                  Preview Rehearsal Summaries
                                </button>
                                <button
                                  className="secondary"
                                  onClick={() => void queueRehearsalSummaryNow()}
                                  disabled={busy}
                                >
                                  Queue All to Slack
                                </button>
                              </div>
                              {rehearsalSummaries !== null &&
                                (rehearsalSummaries.length === 0 ? (
                                  <p className="meta">No rehearsal summaries available.</p>
                                ) : (
                                  rehearsalSummaries.map((summary) => (
                                    <div
                                      key={`summary:${summary.sessionId}`}
                                      className="card inset-card"
                                    >
                                      <p className="meta">
                                        {summary.kind} on {prettyDate(summary.date)} - yes{" "}
                                        {summary.counts.yes}, maybe {summary.counts.maybe}, no{" "}
                                        {summary.counts.no}, pending {summary.counts.pending}
                                      </p>
                                      <pre className="summary-preview">{summary.message}</pre>
                                      <button
                                        className="secondary"
                                        onClick={() =>
                                          void queueRehearsalSummaryNow(summary.sessionId)
                                        }
                                        disabled={busy}
                                      >
                                        Queue This Summary to Slack
                                      </button>
                                    </div>
                                  ))
                                ))}
                            </div>
                          </div>
                        );
                      })()}
                    </section>

                    <section className="card inset-card">
                      <h3>Sessions</h3>
                      <div className="table-wrap">
                        <table>
                          <thead>
                            <tr>
                              <th>Kind</th>
                              <th>Date</th>
                              <th>Venue</th>
                              <th>Presenter Task</th>
                              <th>Actions</th>
                            </tr>
                          </thead>
                          <tbody>
                            {organizerState.dashboard.sessions.map((sessionRecord) => {
                              const sessionTasks = relatedTasks(
                                organizerState.dashboard?.tasks,
                                "Session",
                                sessionRecord.sessionId
                              );

                              return (
                                <tr key={sessionRecord.sessionId}>
                                  <td>{sessionRecord.kind}</td>
                                  <td>{prettyDate(sessionRecord.date)}</td>
                                  <td>
                                    {sessionRecord.venueOverride ??
                                      organizerState.dashboard?.event.venueName ??
                                      "-"}
                                  </td>
                                  <td>
                                    <InlineTaskList
                                      tasks={sessionTasks}
                                      empty="-"
                                      prettyDate={prettyDate}
                                    />
                                  </td>
                                  <td>
                                    <button
                                      className="secondary"
                                      onClick={() => editSession(sessionRecord)}
                                    >
                                      Edit
                                    </button>
                                  </td>
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      </div>
                    </section>

                    <section className="card inset-card wide">
                      <h3>Task Board</h3>
                      <div className="task-list">
                        {organizerState.dashboard.tasks.map((task) => (
                          <article key={task.taskId} className="task-card">
                            <div className="task-head">
                              <strong>{task.title}</strong>
                              <span className={`pill status-${task.status}`}>{task.status}</span>
                            </div>
                            <p className="meta">
                              Due {prettyDate(task.dueDate)} · Roles {task.eligibleRoles.join(", ")}
                              {task.sourceEntityType && task.sourceEntityId
                                ? task.sourceEntityType === "PresenterOnEvent"
                                  ? ` · Presenter ${nameFor(task.sourceEntityId.split(":")[1] ?? "")}`
                                  : ` · Session ${sessionLabelFor(task.sourceEntityId)}`
                                : ""}
                            </p>
                            {task.targetAnchor ? (
                              <p className="meta">Inline target: #{task.targetAnchor}</p>
                            ) : null}
                            <div className="row">
                              {task.assignmentMode === "claimable" ? (
                                <button
                                  className="secondary"
                                  onClick={() => actOnTask(task.taskId, "claim")}
                                >
                                  Claim
                                </button>
                              ) : null}
                              <button onClick={() => actOnTask(task.taskId, "complete")}>
                                Complete
                              </button>
                              <button
                                className="secondary"
                                onClick={() => actOnTask(task.taskId, "snooze")}
                              >
                                Snooze 2d
                              </button>
                              <button
                                className="warn"
                                onClick={() => actOnTask(task.taskId, "dismiss")}
                              >
                                Dismiss
                              </button>
                            </div>
                          </article>
                        ))}
                      </div>
                    </section>

                    <section className="card inset-card wide">
                      <h3>Expenses</h3>
                      <form className="stack" onSubmit={submitExpense}>
                        <div className="auth-grid">
                          <label>
                            Event ID
                            <input
                              value={expenseForm.eventId}
                              onChange={(event) =>
                                setExpenseForm((current) => ({
                                  ...current,
                                  eventId: event.target.value
                                }))
                              }
                              placeholder={organizerState.selectedEventId || "optional"}
                            />
                          </label>
                          <label>
                            Paid By
                            <select
                              value={expenseForm.paidByUserId}
                              onChange={(event) =>
                                setExpenseForm((current) => ({
                                  ...current,
                                  paidByUserId: event.target.value
                                }))
                              }
                            >
                              <option value="">Select...</option>
                              {directoryUsers.map((user) => (
                                <option key={user.userId} value={user.userId}>
                                  {user.displayName}
                                </option>
                              ))}
                            </select>
                          </label>
                        </div>
                        <div className="auth-grid">
                          <label>
                            Merchant
                            <input
                              value={expenseForm.merchant}
                              onChange={(event) =>
                                setExpenseForm((current) => ({
                                  ...current,
                                  merchant: event.target.value
                                }))
                              }
                            />
                          </label>
                          <label>
                            Category
                            <input
                              value={expenseForm.category}
                              onChange={(event) =>
                                setExpenseForm((current) => ({
                                  ...current,
                                  category: event.target.value
                                }))
                              }
                            />
                          </label>
                        </div>
                        <div className="auth-grid">
                          <label>
                            Amount (cents)
                            <input
                              value={expenseForm.amountCents}
                              onChange={(event) =>
                                setExpenseForm((current) => ({
                                  ...current,
                                  amountCents: event.target.value
                                }))
                              }
                            />
                          </label>
                          <label>
                            Status
                            <select
                              value={expenseForm.status}
                              onChange={(event) =>
                                setExpenseForm((current) => ({
                                  ...current,
                                  status: event.target.value
                                }))
                              }
                            >
                              <option value="submitted">submitted</option>
                              <option value="paid">paid</option>
                              <option value="reimbursed">reimbursed</option>
                            </select>
                          </label>
                        </div>
                        <label>
                          Comment
                          <textarea
                            value={expenseForm.comment}
                            onChange={(event) =>
                              setExpenseForm((current) => ({
                                ...current,
                                comment: event.target.value
                              }))
                            }
                          />
                        </label>
                        <label>
                          Receipt URL
                          <input
                            value={expenseForm.receiptAssetUrl}
                            onChange={(event) =>
                              setExpenseForm((current) => ({
                                ...current,
                                receiptAssetUrl: event.target.value
                              }))
                            }
                          />
                        </label>
                        <label>
                          Upload Receipt
                          <input
                            type="file"
                            accept="image/*,application/pdf"
                            onChange={(event) => {
                              const file = event.target.files?.[0];
                              if (file) {
                                void handleExpenseReceiptUpload(file);
                              }
                            }}
                          />
                        </label>
                        <button type="submit" disabled={busy}>
                          Record Expense
                        </button>
                      </form>

                      <div className="row">
                        <button
                          className="secondary"
                          onClick={() => void downloadExpenseExport("csv")}
                          disabled={busy}
                        >
                          Export CSV
                        </button>
                        <button
                          className="secondary"
                          onClick={() => void downloadExpenseExport("pdf")}
                          disabled={busy}
                        >
                          Export PDF (with receipts)
                        </button>
                      </div>

                      <div className="task-list">
                        {expenses.map((expense) => (
                          <article key={expense.expenseId} className="task-card">
                            <div className="task-head">
                              <strong>
                                {expense.merchant ?? "Expense"} · {expense.amountCents}{" "}
                                {expense.currency}
                              </strong>
                              <span className={`pill status-${expense.status}`}>
                                {expense.status}
                              </span>
                            </div>
                            <p className="meta">
                              Event {expense.eventId ?? "-"} · Paid by{" "}
                              {expense.paidByUserId ? nameFor(expense.paidByUserId) : "-"} ·{" "}
                              {prettyDate(expense.occurredAt)}
                            </p>
                            <p className="meta">{expense.comment ?? "No comment"}</p>
                            {expense.receiptAssetUrl ? (
                              isPrivateAssetValue(expense.receiptAssetUrl) ? (
                                <button
                                  className="secondary"
                                  onClick={() => void openPrivateAsset(expense.receiptAssetUrl!)}
                                  disabled={busy}
                                >
                                  Open receipt
                                </button>
                              ) : (
                                <a href={expense.receiptAssetUrl} target="_blank" rel="noreferrer">
                                  Open receipt
                                </a>
                              )
                            ) : null}
                            <div className="row">
                              <button
                                className="secondary"
                                onClick={() => void updateExpenseStatus(expense.expenseId, "paid")}
                              >
                                Mark Paid
                              </button>
                              {reimburseDrafts[expense.expenseId] ? null : (
                                <button
                                  className="secondary"
                                  onClick={() => openReimburseDraft(expense)}
                                >
                                  Reimburse...
                                </button>
                              )}
                            </div>
                            {reimburseDrafts[expense.expenseId] ? (
                              <div className="stack meta-block">
                                <div className="auth-grid">
                                  <label>
                                    Reimburse To
                                    <select
                                      value={reimburseDrafts[expense.expenseId]?.toUserId ?? ""}
                                      onChange={(event) =>
                                        setReimburseDrafts((current) => ({
                                          ...current,
                                          [expense.expenseId]: {
                                            ...current[expense.expenseId]!,
                                            toUserId: event.target.value
                                          }
                                        }))
                                      }
                                    >
                                      <option value="">Select...</option>
                                      {directoryUsers.map((user) => (
                                        <option key={user.userId} value={user.userId}>
                                          {user.displayName}
                                        </option>
                                      ))}
                                    </select>
                                  </label>
                                  <label>
                                    Transfer Amount (cents)
                                    <input
                                      value={reimburseDrafts[expense.expenseId]?.amountCents ?? ""}
                                      onChange={(event) =>
                                        setReimburseDrafts((current) => ({
                                          ...current,
                                          [expense.expenseId]: {
                                            ...current[expense.expenseId]!,
                                            amountCents: event.target.value
                                          }
                                        }))
                                      }
                                    />
                                  </label>
                                </div>
                                <label>
                                  Transfer Note
                                  <input
                                    value={reimburseDrafts[expense.expenseId]?.note ?? ""}
                                    onChange={(event) =>
                                      setReimburseDrafts((current) => ({
                                        ...current,
                                        [expense.expenseId]: {
                                          ...current[expense.expenseId]!,
                                          note: event.target.value
                                        }
                                      }))
                                    }
                                  />
                                </label>
                                <div className="row">
                                  <button
                                    onClick={() => void confirmReimbursement(expense.expenseId)}
                                    disabled={busy || !reimburseDrafts[expense.expenseId]?.toUserId}
                                  >
                                    Confirm Reimbursement
                                  </button>
                                  <button
                                    className="secondary"
                                    onClick={() => closeReimburseDraft(expense.expenseId)}
                                  >
                                    Cancel
                                  </button>
                                </div>
                              </div>
                            ) : null}
                            {expense.transfers.length > 0 ? (
                              <div className="stack meta-block">
                                <strong>Transfer History</strong>
                                {expense.transfers.map((transfer) => (
                                  <p className="meta" key={transfer.transferId}>
                                    {prettyDate(transfer.occurredAt)}: {transfer.amountCents} to{" "}
                                    {transfer.toUserId ? nameFor(transfer.toUserId) : "-"}
                                    {transfer.note ? ` · ${transfer.note}` : ""}
                                  </p>
                                ))}
                              </div>
                            ) : null}
                          </article>
                        ))}
                      </div>
                    </section>

                    <section className="card inset-card wide" id="public-program">
                      <h3>Public Program</h3>
                      <p className="meta">
                        Controls what appears for this event on the public marketing site.{" "}
                        {organizerState.dashboard.event.programPublishedAt
                          ? `Published ${prettyDate(
                              organizerState.dashboard.event.programPublishedAt
                            )}.`
                          : "Not published yet."}
                      </p>
                      <label>
                        Public Description
                        <textarea
                          value={effectiveProgramDraft().publicDescription}
                          onChange={(event) =>
                            setProgramDraft({
                              ...effectiveProgramDraft(),
                              publicDescription: event.target.value
                            })
                          }
                        />
                      </label>
                      <div className="auth-grid">
                        <label>
                          Ticket URL
                          <input
                            value={effectiveProgramDraft().ticketUrl}
                            onChange={(event) =>
                              setProgramDraft({
                                ...effectiveProgramDraft(),
                                ticketUrl: event.target.value
                              })
                            }
                          />
                        </label>
                        <label>
                          Poster Image URL
                          <input
                            value={effectiveProgramDraft().posterImageUrl}
                            onChange={(event) =>
                              setProgramDraft({
                                ...effectiveProgramDraft(),
                                posterImageUrl: event.target.value
                              })
                            }
                          />
                        </label>
                      </div>
                      <label>
                        Upload Poster
                        <input
                          type="file"
                          accept="image/*"
                          onChange={(event) => {
                            const file = event.target.files?.[0];
                            if (file) {
                              void handlePosterUpload(file);
                            }
                          }}
                        />
                      </label>
                      <div className="row">
                        <button onClick={() => void saveProgramDetails()} disabled={busy}>
                          Save Program Details
                        </button>
                        {organizerState.dashboard.event.programPublishedAt ? (
                          <button
                            className="secondary"
                            onClick={() => void setProgramPublished(false)}
                            disabled={busy}
                          >
                            Unpublish Program
                          </button>
                        ) : (
                          <button
                            className="secondary"
                            onClick={() => void setProgramPublished(true)}
                            disabled={busy}
                          >
                            Publish Program
                          </button>
                        )}
                      </div>
                    </section>
                  </div>
                </>
              ) : (
                <p className="meta">Create or select an event to load the organizer dashboard.</p>
              )}
            </section>
          </section>

          <section className="grid" id="public-site">
            <section className="card wide">
              <div className="section-head">
                <div>
                  <h2>Public Site Content</h2>
                  <p className="meta">
                    Sponsors and static pages served to the public marketing site.
                  </p>
                </div>
              </div>

              <div className="split-two">
                <div className="stack">
                  <h3>Sponsors</h3>
                  <form className="stack" onSubmit={submitSponsor}>
                    <div className="auth-grid">
                      <label>
                        Sponsor Name
                        <input
                          value={sponsorForm.name}
                          onChange={(event) =>
                            setSponsorForm((current) => ({ ...current, name: event.target.value }))
                          }
                        />
                      </label>
                      <label>
                        Tier
                        <input
                          value={sponsorForm.tier}
                          onChange={(event) =>
                            setSponsorForm((current) => ({ ...current, tier: event.target.value }))
                          }
                        />
                      </label>
                    </div>
                    <div className="auth-grid">
                      <label>
                        Website URL
                        <input
                          value={sponsorForm.url}
                          onChange={(event) =>
                            setSponsorForm((current) => ({ ...current, url: event.target.value }))
                          }
                        />
                      </label>
                      <label>
                        Logo URL
                        <input
                          value={sponsorForm.logoUrl}
                          onChange={(event) =>
                            setSponsorForm((current) => ({
                              ...current,
                              logoUrl: event.target.value
                            }))
                          }
                        />
                      </label>
                    </div>
                    <label>
                      Blurb
                      <textarea
                        value={sponsorForm.blurb}
                        onChange={(event) =>
                          setSponsorForm((current) => ({ ...current, blurb: event.target.value }))
                        }
                      />
                    </label>
                    <button type="submit" disabled={busy || !sponsorForm.name}>
                      Add Sponsor
                    </button>
                  </form>

                  <div className="table-wrap">
                    <table>
                      <thead>
                        <tr>
                          <th>Name</th>
                          <th>Tier</th>
                          <th>Active</th>
                          <th>Actions</th>
                        </tr>
                      </thead>
                      <tbody>
                        {sponsors.map((sponsor) => (
                          <tr key={sponsor.sponsorId}>
                            <td>{sponsor.name}</td>
                            <td>{sponsor.tier ?? "-"}</td>
                            <td>{sponsor.active ? "yes" : "no"}</td>
                            <td>
                              <div className="row">
                                <button
                                  className="secondary"
                                  onClick={() => void toggleSponsorActive(sponsor)}
                                  disabled={busy}
                                >
                                  {sponsor.active ? "Deactivate" : "Activate"}
                                </button>
                                <button
                                  className="secondary"
                                  onClick={() => void removeSponsor(sponsor)}
                                  disabled={busy}
                                >
                                  Remove
                                </button>
                              </div>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>

                <div className="stack">
                  <h3>Site Pages</h3>
                  <form className="stack" onSubmit={submitSitePage}>
                    <label>
                      Page
                      <select
                        value={sitePageForm.pageId}
                        onChange={(event) => selectSitePage(event.target.value)}
                      >
                        <option value="what-is-pechakucha">what-is-pechakucha</option>
                        <option value="be-a-presenter">be-a-presenter</option>
                        <option value="attend">attend</option>
                        <option value="organizers">organizers</option>
                        <option value="sponsors">sponsors</option>
                      </select>
                    </label>
                    <label>
                      Page Title
                      <input
                        value={sitePageForm.title}
                        onChange={(event) =>
                          setSitePageForm((current) => ({
                            ...current,
                            title: event.target.value
                          }))
                        }
                      />
                    </label>
                    <label>
                      Body HTML
                      <textarea
                        rows={8}
                        value={sitePageForm.bodyHtml}
                        onChange={(event) =>
                          setSitePageForm((current) => ({
                            ...current,
                            bodyHtml: event.target.value
                          }))
                        }
                      />
                    </label>
                    <label>
                      Hero Image URL
                      <input
                        value={sitePageForm.heroImageUrl}
                        onChange={(event) =>
                          setSitePageForm((current) => ({
                            ...current,
                            heroImageUrl: event.target.value
                          }))
                        }
                      />
                    </label>
                    <label className="checkbox-label">
                      <input
                        type="checkbox"
                        checked={sitePageForm.published}
                        onChange={(event) =>
                          setSitePageForm((current) => ({
                            ...current,
                            published: event.target.checked
                          }))
                        }
                      />
                      Published
                    </label>
                    <button type="submit" disabled={busy}>
                      Save Page
                    </button>
                  </form>
                  <p className="meta">
                    Saved pages:{" "}
                    {sitePages.length > 0
                      ? sitePages
                          .map((page) => `${page.pageId}${page.published ? "" : " (draft)"}`)
                          .join(", ")
                      : "none yet"}
                  </p>
                </div>
              </div>
            </section>
          </section>

          <section className="grid" id="users-access">
            <section className="card wide">
              <div className="section-head">
                <div>
                  <h2>Users & Access</h2>
                  <p className="meta">
                    Create users, send invitations, manage grants, and keep organizer notes.
                  </p>
                </div>
              </div>

              <form className="stack" onSubmit={submitUser}>
                <div className="auth-grid">
                  <label>
                    Email
                    <input
                      value={userForm.email}
                      onChange={(event) =>
                        setUserForm((current) => ({ ...current, email: event.target.value }))
                      }
                    />
                  </label>
                  <label>
                    Display Name
                    <input
                      value={userForm.displayName}
                      onChange={(event) =>
                        setUserForm((current) => ({ ...current, displayName: event.target.value }))
                      }
                    />
                  </label>
                </div>
                <label>
                  Phone
                  <input
                    value={userForm.phone}
                    onChange={(event) =>
                      setUserForm((current) => ({ ...current, phone: event.target.value }))
                    }
                  />
                </label>
                <div className="row">
                  <button type="submit" disabled={busy}>
                    Create User
                  </button>
                </div>
              </form>

              <div className="panel-grid">
                <section className="card inset-card">
                  <h3>User Directory</h3>
                  <label>
                    Search
                    <input
                      value={userSearch}
                      onChange={(event) => setUserSearch(event.target.value)}
                    />
                  </label>
                  <div className="list-block">
                    {filteredUsers.map((user) => (
                      <button
                        key={user.userId}
                        className={`list-item ${selectedUserId === user.userId ? "active" : ""}`}
                        onClick={() => loadUserDetail(user.userId)}
                      >
                        <span>{user.displayName}</span>
                        <span className="meta">{user.email ?? user.status}</span>
                      </button>
                    ))}
                  </div>
                </section>

                <section className="card inset-card">
                  <h3>User Detail</h3>
                  {selectedUserDetail ? (
                    <div className="stack">
                      <div>
                        <strong>{selectedUserDetail.user.displayName}</strong>
                        <p className="meta">
                          {selectedUserDetail.user.email ?? "no email"} ·{" "}
                          {selectedUserDetail.user.status}
                        </p>
                      </div>

                      <div className="row">
                        <button
                          onClick={handleInviteUser}
                          disabled={busy || !selectedUserDetail.user.email}
                        >
                          {selectedUserDetail.account.accountExists
                            ? "Resend Invite Email"
                            : "Create Account & Invite"}
                        </button>
                        <button
                          className="secondary"
                          onClick={handleResetSelectedUserPassword}
                          disabled={busy || !selectedUserDetail.user.email}
                        >
                          Send Password Reset
                        </button>
                        <button
                          className="secondary"
                          onClick={() =>
                            handleToggleSelectedUserAccount(
                              selectedUserDetail.account.enabled === false
                            )
                          }
                          disabled={busy || !selectedUserDetail.user.email}
                        >
                          {selectedUserDetail.account.enabled === false
                            ? "Enable Sign-In"
                            : "Disable Sign-In"}
                        </button>
                        <button
                          className="secondary"
                          onClick={() =>
                            loadAudit("User", selectedUserDetail.user.userId).then(() =>
                              setAuditQuery({
                                entityType: "User",
                                entityId: selectedUserDetail.user.userId
                              })
                            )
                          }
                        >
                          Load User Audit
                        </button>
                      </div>

                      <p className="meta">
                        Account status:{" "}
                        {selectedUserDetail.account.accountExists
                          ? `${selectedUserDetail.account.userStatus ?? "unknown"}${selectedUserDetail.account.enabled === false ? " (disabled)" : ""}`
                          : "no Cognito account yet"}
                        . Email-code sign-in and password sign-in are both supported. Sending a
                        password reset email also works as password creation for users who have not
                        set one yet.
                      </p>

                      <p className="meta">
                        Cognito groups:{" "}
                        {selectedUserDetail.account.groups.length > 0
                          ? selectedUserDetail.account.groups.join(", ")
                          : "none"}
                      </p>

                      <form className="stack" onSubmit={submitGrant}>
                        <h3>Issue Grant</h3>
                        <div className="split-two">
                          <label>
                            Kind
                            <select
                              value={grantForm.kind}
                              onChange={(event) =>
                                setGrantForm({
                                  kind: event.target.value as GrantKind,
                                  role: defaultRoleForKind(event.target.value as GrantKind),
                                  eventId:
                                    event.target.value === "event"
                                      ? organizerState.selectedEventId || ""
                                      : "",
                                  expiresAt: grantForm.expiresAt
                                })
                              }
                            >
                              <option value="org">org</option>
                              <option value="event">event</option>
                              <option value="standing">standing</option>
                            </select>
                          </label>
                          <label>
                            Role
                            <select
                              value={grantForm.role}
                              onChange={(event) =>
                                setGrantForm((current) => ({
                                  ...current,
                                  role: event.target.value
                                }))
                              }
                            >
                              {grantRoles.map((role) => (
                                <option key={role} value={role}>
                                  {role}
                                </option>
                              ))}
                            </select>
                          </label>
                        </div>
                        {grantForm.kind === "event" ? (
                          <label>
                            Event ID
                            <input
                              value={grantForm.eventId}
                              onChange={(event) =>
                                setGrantForm((current) => ({
                                  ...current,
                                  eventId: event.target.value
                                }))
                              }
                              placeholder={organizerState.selectedEventId || "event-id"}
                            />
                          </label>
                        ) : null}
                        <label>
                          Expires At
                          <input
                            value={grantForm.expiresAt}
                            onChange={(event) =>
                              setGrantForm((current) => ({
                                ...current,
                                expiresAt: event.target.value
                              }))
                            }
                            placeholder="2026-09-01T00:00:00.000Z"
                          />
                        </label>
                        <button type="submit" disabled={busy}>
                          Issue Grant
                        </button>
                      </form>

                      <div className="table-wrap">
                        <table>
                          <thead>
                            <tr>
                              <th>Grant</th>
                              <th>Expires</th>
                              <th>Actions</th>
                            </tr>
                          </thead>
                          <tbody>
                            {selectedUserDetail.grants.map((grant) => (
                              <tr key={grant.grantId}>
                                <td>
                                  {grant.kind}:{grant.role}
                                  {grant.eventId ? `:${grant.eventId}` : ""}
                                </td>
                                <td>{prettyDate(grant.expiresAt)}</td>
                                <td>
                                  <button
                                    className="warn"
                                    onClick={() => handleRevokeGrant(grant.grantId)}
                                  >
                                    Revoke
                                  </button>
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>

                      <form className="stack" onSubmit={submitComment}>
                        <h3>Organizer Notes</h3>
                        <textarea
                          value={commentBody}
                          onChange={(event) => setCommentBody(event.target.value)}
                        />
                        <button type="submit" disabled={busy || !commentBody.trim()}>
                          Add Comment
                        </button>
                      </form>

                      <div className="table-wrap">
                        <table>
                          <thead>
                            <tr>
                              <th>When</th>
                              <th>Author</th>
                              <th>Body</th>
                            </tr>
                          </thead>
                          <tbody>
                            {selectedUserDetail.comments.map((comment) => (
                              <tr key={comment.commentId}>
                                <td>{prettyDate(comment.createdAt)}</td>
                                <td>{nameFor(comment.authorUserId)}</td>
                                <td>{comment.body}</td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  ) : (
                    <p className="meta">
                      Select a user to manage invitations, grants, and comments.
                    </p>
                  )}
                </section>
              </div>
            </section>

            <section className="card">
              <div className="section-head">
                <div>
                  <h2>Audit Inspector</h2>
                  <p className="meta">
                    Query write history for a user, event, task, session, or presenter record.
                  </p>
                </div>
              </div>

              <form className="stack" onSubmit={submitAuditLookup}>
                <div className="split-two">
                  <label>
                    Entity Type
                    <select
                      value={auditQuery.entityType}
                      onChange={(event) =>
                        setAuditQuery((current) => ({ ...current, entityType: event.target.value }))
                      }
                    >
                      <option value="User">User</option>
                      <option value="Event">Event</option>
                      <option value="Grant">Grant</option>
                      <option value="Task">Task</option>
                      <option value="Session">Session</option>
                      <option value="PresenterOnEvent">PresenterOnEvent</option>
                    </select>
                  </label>
                  <label>
                    Entity ID
                    <input
                      value={auditQuery.entityId}
                      onChange={(event) =>
                        setAuditQuery((current) => ({ ...current, entityId: event.target.value }))
                      }
                    />
                  </label>
                </div>
                <div className="row">
                  <button type="submit" disabled={busy || !auditQuery.entityId}>
                    Load Audit
                  </button>
                  {organizerState.selectedEventId ? (
                    <button
                      className="secondary"
                      type="button"
                      onClick={() => {
                        setAuditQuery({
                          entityType: "Event",
                          entityId: organizerState.selectedEventId
                        });
                        void loadAudit("Event", organizerState.selectedEventId);
                      }}
                    >
                      Selected Event Audit
                    </button>
                  ) : null}
                </div>
              </form>

              <div className="table-wrap">
                <table>
                  <thead>
                    <tr>
                      <th>When</th>
                      <th>Action</th>
                      <th>Actor</th>
                      <th>After</th>
                    </tr>
                  </thead>
                  <tbody>
                    {auditEntries.map((entry) => (
                      <tr key={entry.auditId}>
                        <td>{prettyDate(entry.timestamp)}</td>
                        <td>{entry.action}</td>
                        <td>{nameFor(entry.actorUserId)}</td>
                        <td>{compactJson(entry.after)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          </section>
        </>
      ) : null}

      {presenterView ? (
        <section className="card" id="presenter-self-service">
          <div className="section-head">
            <div>
              <h2>Presenter Self-Service</h2>
              <p className="meta">
                Review event details, update presenter materials, RSVP to rehearsals, and follow
                task links into the exact section that needs attention.
              </p>
            </div>
            <button className="secondary" type="button" onClick={() => setShortcutHelpOpen(true)}>
              Shortcuts
            </button>
          </div>

          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Event</th>
                  <th>Status</th>
                  <th>Bio</th>
                  <th>Headshot</th>
                  <th>RSVP</th>
                </tr>
              </thead>
              <tbody>
                {presenterState.events.map(({ event, presenter }) => {
                  const rehearsalSessions = (event.sessions ?? []).filter((session) =>
                    session.kind.startsWith("rehearsal")
                  );
                  const totalRsvps = rehearsalSessions.length;
                  const answeredRsvps = rehearsalSessions.filter(
                    (session) => presenter.rsvpBySession?.[session.sessionId]
                  ).length;

                  return (
                    <tr key={event.eventId}>
                      <td>{event.name}</td>
                      <td>{presenter.pipelineStatus}</td>
                      <td>{presenter.bioSubmittedAt ? "submitted" : "pending"}</td>
                      <td>{presenter.photoSubmittedAt ? "submitted" : "pending"}</td>
                      <td>{totalRsvps > 0 ? `${answeredRsvps}/${totalRsvps}` : "not open"}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          <form className="stack presenter-form" onSubmit={submitPresenterProfile}>
            <label>
              Event
              <select
                value={presenterProfileForm.eventId}
                onChange={(event) => {
                  const selected = presenterState.events.find(
                    ({ event: eventRecord }) => eventRecord.eventId === event.target.value
                  );
                  setPresenterProfileForm((current) => ({
                    ...current,
                    eventId: event.target.value,
                    programDisplayName: selected?.presenter.programDisplayName ?? "",
                    preferredPronouns:
                      selected?.presenter.preferredPronouns ?? me?.user.pronouns ?? "",
                    bio: selected?.presenter.bio ?? "",
                    headshotUrl: selected?.presenter.headshotUrl ?? "",
                    instagram: selected?.presenter.socialLinks?.instagram ?? "",
                    bluesky: selected?.presenter.socialLinks?.bluesky ?? "",
                    linkedin: selected?.presenter.socialLinks?.linkedin ?? "",
                    website: selected?.presenter.socialLinks?.website ?? "",
                    presentationUploadUrl: selected?.presenter.presentationUploadUrl ?? "",
                    externalPresentationUrl: selected?.presenter.externalPresentationUrl ?? "",
                    dietaryRestrictions: selected?.presenter.dietaryRestrictions ?? "",
                    rsvpBySession: selected?.presenter.rsvpBySession ?? {},
                    mailingListGeneral:
                      selected?.presenter.mailingListPreferences?.general === true,
                    mailingListPresenterAlumni:
                      selected?.presenter.mailingListPreferences?.presenterAlumni === true,
                    videoProofApproved: Boolean(selected?.presenter.videoProofApprovedAt)
                  }));
                }}
              >
                <option value="">Select event</option>
                {presenterState.events.map(({ event }) => (
                  <option key={event.eventId} value={event.eventId}>
                    {event.name}
                  </option>
                ))}
              </select>
            </label>
            {presenterProfileForm.eventId
              ? (() => {
                  const selected = presenterState.events.find(
                    ({ event }) => event.eventId === presenterProfileForm.eventId
                  );
                  if (!selected) {
                    return null;
                  }

                  const rehearsalSessions = (selected.event.sessions ?? []).filter((session) =>
                    session.kind.startsWith("rehearsal")
                  );

                  return (
                    <>
                      <section className="card inset-card stack" id="event-overview">
                        <h3>Event Info</h3>
                        <p className="meta">
                          {selected.event.name} · {prettyDate(selected.event.date)} ·{" "}
                          {selected.event.venueName}
                        </p>
                        <p className="meta">
                          Event timing: {selected.event.doorsTime ?? "TBD"} doors,{" "}
                          {selected.event.eventStartTime ?? "TBD"} start
                        </p>
                        <div className="stack">
                          {rehearsalSessions.map((session) => (
                            <div key={session.sessionId} className="stat-card">
                              <strong>{prettySessionLabel(session)}</strong>
                              <span className="meta">
                                {session.venueOverride ?? selected.event.venueName}
                                {session.presenterRsvpDeadline
                                  ? ` · RSVP by ${prettyDate(session.presenterRsvpDeadline)}`
                                  : ""}
                              </span>
                              {session.meetingUrl ? (
                                <a href={session.meetingUrl} target="_blank" rel="noreferrer">
                                  Session link
                                </a>
                              ) : null}
                            </div>
                          ))}
                        </div>
                      </section>

                      <section className="card inset-card stack" id="task-list">
                        <h3>My Tasks</h3>
                        <InlineTaskList
                          tasks={selected.event.tasks ?? []}
                          empty="No presenter tasks are currently assigned."
                          prettyDate={prettyDate}
                          onComplete={(taskId) => actOnTask(taskId, "complete")}
                        />
                      </section>
                    </>
                  );
                })()
              : null}
            <section className="card inset-card stack" id="profile">
              <h3>Presenter Profile</h3>
              <InlineTaskList
                tasks={(() => {
                  const selected = presenterState.events.find(
                    ({ event }) => event.eventId === presenterProfileForm.eventId
                  );
                  return tasksForAnchor(selected?.event.tasks, "profile");
                })()}
                empty=""
                prettyDate={prettyDate}
                onComplete={(taskId) => actOnTask(taskId, "complete")}
              />
              <div className="auth-grid">
                <label>
                  Display Name for Event Materials
                  <input
                    placeholder={me?.user.displayName}
                    value={presenterProfileForm.programDisplayName}
                    onChange={(event) =>
                      setPresenterProfileForm((current) => ({
                        ...current,
                        programDisplayName: event.target.value
                      }))
                    }
                  />
                </label>
                <label>
                  Preferred Pronouns
                  <input
                    value={presenterProfileForm.preferredPronouns}
                    onChange={(event) =>
                      setPresenterProfileForm((current) => ({
                        ...current,
                        preferredPronouns: event.target.value
                      }))
                    }
                  />
                </label>
              </div>
              <label>
                Bio (900 chars max, links/newlines/basic markdown ok)
                <BioEditor
                  value={presenterProfileForm.bio}
                  onChange={(bio) => setPresenterProfileForm((current) => ({ ...current, bio }))}
                />
              </label>
              <label>
                Headshot URL
                <input
                  value={presenterProfileForm.headshotUrl}
                  onChange={(event) =>
                    setPresenterProfileForm((current) => ({
                      ...current,
                      headshotUrl: event.target.value
                    }))
                  }
                />
              </label>
              <label>
                Upload Headshot
                <input
                  type="file"
                  accept="image/*"
                  onChange={(event) => {
                    const file = event.target.files?.[0];
                    if (file) {
                      void handlePresenterAssetUpload("headshot", file);
                    }
                  }}
                />
              </label>
              <div className="auth-grid">
                <label>
                  Instagram
                  <input
                    value={presenterProfileForm.instagram}
                    onChange={(event) =>
                      setPresenterProfileForm((current) => ({
                        ...current,
                        instagram: event.target.value
                      }))
                    }
                  />
                </label>
                <label>
                  Bluesky
                  <input
                    value={presenterProfileForm.bluesky}
                    onChange={(event) =>
                      setPresenterProfileForm((current) => ({
                        ...current,
                        bluesky: event.target.value
                      }))
                    }
                  />
                </label>
              </div>
              <div className="auth-grid">
                <label>
                  LinkedIn
                  <input
                    value={presenterProfileForm.linkedin}
                    onChange={(event) =>
                      setPresenterProfileForm((current) => ({
                        ...current,
                        linkedin: event.target.value
                      }))
                    }
                  />
                </label>
                <label>
                  Website
                  <input
                    value={presenterProfileForm.website}
                    onChange={(event) =>
                      setPresenterProfileForm((current) => ({
                        ...current,
                        website: event.target.value
                      }))
                    }
                  />
                </label>
              </div>
              <div className="auth-grid">
                <label>
                  Shared Template Upload Link
                  <input value={presenterProfileForm.presentationUploadUrl} readOnly />
                  {isPrivateAssetValue(presenterProfileForm.presentationUploadUrl) ? (
                    <button
                      type="button"
                      className="secondary"
                      onClick={() =>
                        void openPrivateAsset(presenterProfileForm.presentationUploadUrl)
                      }
                      disabled={busy}
                    >
                      Open uploaded presentation
                    </button>
                  ) : null}
                </label>
                <label>
                  Alternate Presentation Upload URL
                  <input
                    value={presenterProfileForm.externalPresentationUrl}
                    onChange={(event) =>
                      setPresenterProfileForm((current) => ({
                        ...current,
                        externalPresentationUrl: event.target.value
                      }))
                    }
                  />
                </label>
              </div>
              <label>
                Upload Presentation File
                <input
                  type="file"
                  accept=".pdf,.ppt,.pptx,application/pdf,application/vnd.ms-powerpoint,application/vnd.openxmlformats-officedocument.presentationml.presentation"
                  onChange={(event) => {
                    const file = event.target.files?.[0];
                    if (file) {
                      void handlePresenterAssetUpload("presentation", file);
                    }
                  }}
                />
              </label>
              <label>
                Dietary Restrictions
                <input
                  value={presenterProfileForm.dietaryRestrictions}
                  onChange={(event) =>
                    setPresenterProfileForm((current) => ({
                      ...current,
                      dietaryRestrictions: event.target.value
                    }))
                  }
                />
              </label>
              <section className="stack meta-block">
                <h4>Mailing Lists</h4>
                <label className="checkbox-row">
                  <input
                    type="checkbox"
                    checked={presenterProfileForm.mailingListGeneral}
                    onChange={(event) =>
                      setPresenterProfileForm((current) => ({
                        ...current,
                        mailingListGeneral: event.target.checked
                      }))
                    }
                  />
                  Join the general mailing list
                </label>
                <label className="checkbox-row">
                  <input
                    type="checkbox"
                    checked={presenterProfileForm.mailingListPresenterAlumni}
                    onChange={(event) =>
                      setPresenterProfileForm((current) => ({
                        ...current,
                        mailingListPresenterAlumni: event.target.checked
                      }))
                    }
                  />
                  Join the presenter alumni list
                </label>
                {selectedPresenterEvent?.presenter.mailingListPreferences?.syncedAt ? (
                  <p className="meta">
                    Last synced:{" "}
                    {prettyDate(selectedPresenterEvent.presenter.mailingListPreferences.syncedAt)}
                  </p>
                ) : null}
                {selectedPresenterEvent?.presenter.mailingListPreferences?.lastError ? (
                  <p className="error">
                    Mailchimp sync issue:{" "}
                    {selectedPresenterEvent.presenter.mailingListPreferences.lastError}
                  </p>
                ) : null}
              </section>
            </section>
            <section className="card inset-card stack" id="rsvp">
              <h3>Rehearsal RSVP</h3>
              <InlineTaskList
                tasks={(() => {
                  const selected = presenterState.events.find(
                    ({ event }) => event.eventId === presenterProfileForm.eventId
                  );
                  return tasksForAnchor(selected?.event.tasks, "rsvp");
                })()}
                empty=""
                prettyDate={prettyDate}
                onComplete={(taskId) => actOnTask(taskId, "complete")}
              />
              {(() => {
                const selected = presenterState.events.find(
                  ({ event }) => event.eventId === presenterProfileForm.eventId
                );
                const rehearsalSessions = (selected?.event.sessions ?? []).filter((session) =>
                  session.kind.startsWith("rehearsal")
                );

                if (rehearsalSessions.length === 0) {
                  return <p className="meta">No rehearsal sessions have been scheduled yet.</p>;
                }

                return rehearsalSessions.map((session) => (
                  <label key={session.sessionId} className="stack">
                    <span>
                      {prettySessionLabel(session)}
                      {session.presenterRsvpDeadline
                        ? ` · RSVP by ${prettyDate(session.presenterRsvpDeadline)}`
                        : ""}
                    </span>
                    <select
                      value={presenterProfileForm.rsvpBySession[session.sessionId] ?? ""}
                      onChange={(event) =>
                        setPresenterProfileForm((current) => ({
                          ...current,
                          rsvpBySession: {
                            ...current.rsvpBySession,
                            [session.sessionId]: event.target.value
                          }
                        }))
                      }
                    >
                      <option value="">Select RSVP</option>
                      <option value="yes">Yes</option>
                      <option value="no">No</option>
                      <option value="maybe">Maybe</option>
                    </select>
                  </label>
                ));
              })()}
            </section>
            <section className="card inset-card stack" id="presentation-tips">
              <h3>Presentation Resources</h3>
              <InlineTaskList
                tasks={(() => {
                  const selected = presenterState.events.find(
                    ({ event }) => event.eventId === presenterProfileForm.eventId
                  );
                  return tasksForAnchor(selected?.event.tasks, "presentation-tips");
                })()}
                empty=""
                prettyDate={prettyDate}
                onComplete={(taskId) => actOnTask(taskId, "complete")}
              />
              {(() => {
                const selected = presenterState.events.find(
                  ({ event }) => event.eventId === presenterProfileForm.eventId
                );
                return (
                  <>
                    {selected?.presenter.oneDriveTemplateUrl ? (
                      <a
                        href={selected.presenter.oneDriveTemplateUrl}
                        target="_blank"
                        rel="noreferrer"
                      >
                        Open shared PowerPoint template
                      </a>
                    ) : (
                      <p className="meta">
                        Template link will appear here when your organizer shares it.
                      </p>
                    )}
                    <p className="meta">
                      Tips: keep to 20 slides, aim for clear visuals, test links/videos in advance,
                      and use the alternate upload field above if you are not using the shared
                      template.
                    </p>
                  </>
                );
              })()}
            </section>
            <label className="checkbox-row">
              <input
                type="checkbox"
                checked={presenterProfileForm.videoProofApproved}
                onChange={(event) =>
                  setPresenterProfileForm((current) => ({
                    ...current,
                    videoProofApproved: event.target.checked
                  }))
                }
              />
              Approve video proof
            </label>
            <button type="submit" disabled={!session || busy || !presenterProfileForm.eventId}>
              Save Presenter Updates
            </button>
          </form>
        </section>
      ) : null}

      {notice ? <p className="meta">{notice}</p> : null}
      {error ? <p className="error">{error}</p> : null}
      <ShortcutHelp open={shortcutHelpOpen} onClose={() => setShortcutHelpOpen(false)} />
    </main>
  );
}
