import { lazy, ReactNode, Suspense } from "react";
import { Navigate, Route, Routes, useLocation } from "react-router";
import { AuthProvider, useAuth, useSignedIn } from "./auth/AuthContext";
import { Button } from "./components/catalyst/button";
import { ErrorBoundary } from "./components/ErrorBoundary";
import { ToastProvider, useToast } from "./components/toast";
import { ErrorNotice, Loading } from "./components/ui";
import { AppShell } from "./layout/AppShell";
import type { Access } from "./lib/access";

// Each page is its own download, fetched the first time it is visited.
const SignInPage = lazy(() => import("./pages/SignInPage"));
const HomePage = lazy(() => import("./pages/HomePage"));
const TasksPage = lazy(() => import("./pages/TasksPage"));
const TriggeredTasksPage = lazy(() => import("./pages/TriggeredTasksPage"));
const CalendarPage = lazy(() => import("./pages/CalendarPage"));
const PresentationsPage = lazy(() => import("./pages/PresentationsPage"));
const RsvpPage = lazy(() => import("./pages/RsvpPage"));
const EventsPage = lazy(() => import("./pages/events/EventsPage"));
const EventLayout = lazy(() => import("./pages/events/EventLayout"));
const OverviewTab = lazy(() => import("./pages/events/OverviewTab"));
const PresentersTab = lazy(() => import("./pages/events/PresentersTab"));
const SessionsTab = lazy(() => import("./pages/events/SessionsTab"));
const TasksTab = lazy(() => import("./pages/events/TasksTab"));
const ProgramTab = lazy(() => import("./pages/events/ProgramTab"));
const MarketingTab = lazy(() => import("./pages/events/MarketingTab"));
const VenuesPage = lazy(() => import("./pages/events/VenuesPage"));
const ExpensesPage = lazy(() => import("./pages/ExpensesPage"));
const SitePage = lazy(() => import("./pages/SitePage"));
const ContactsPage = lazy(() => import("./pages/ContactsPage"));
const ProposalsPage = lazy(() => import("./pages/ProposalsPage"));
const ProposalDetailPage = lazy(() => import("./pages/ProposalDetailPage"));
const UsersPage = lazy(() => import("./pages/UsersPage"));
const UserDetailPage = lazy(() => import("./pages/UserDetailPage"));
const AuditPage = lazy(() => import("./pages/AuditPage"));
const ProfilePage = lazy(() => import("./pages/ProfilePage"));
const SettingsPage = lazy(() => import("./pages/SettingsPage"));
const NotFoundPage = lazy(() => import("./pages/NotFoundPage"));

/** Hides pages the user has no use for. The API enforces the actual permissions. */
function Require({ when, children }: { when: (access: Access) => boolean; children: ReactNode }) {
  const { access } = useSignedIn();
  return when(access) ? children : <Navigate to="/" replace />;
}

const organizers = (access: Access) => access.isOrganizer;
const presenters = (access: Access) => access.isPresenter;

function AccountUnavailable({ message }: { message: string }) {
  const { completeSignIn, signOut } = useAuth();
  const toast = useToast();

  return (
    <main className="mx-auto max-w-lg p-6">
      <ErrorNotice message={message} onRetry={() => void completeSignIn().catch(toast.error)} />
      <Button outline onClick={() => void signOut().catch(toast.error)}>
        Sign Out
      </Button>
    </main>
  );
}

function AppRoutes() {
  const { restoring, session, me, loadError } = useAuth();
  const { pathname } = useLocation();

  if (restoring) {
    return <Loading what="Checking your session" />;
  }

  if (!session) {
    return (
      <ErrorBoundary>
        <Suspense fallback={<Loading />}>
          <SignInPage />
        </Suspense>
      </ErrorBoundary>
    );
  }

  if (!me) {
    return loadError ? <AccountUnavailable message={loadError} /> : <Loading what="Signing in" />;
  }

  const organizerOnly = (page: ReactNode) => <Require when={organizers}>{page}</Require>;

  // Nothing else opens until a new user has saved their profile.
  if (me.user.dietaryRestrictions === undefined && pathname !== "/profile") {
    return <Navigate to="/profile" replace />;
  }

  return (
    <Routes>
      <Route element={<AppShell />}>
        <Route index element={<HomePage />} />
        <Route path="tasks" element={<TasksPage />} />
        <Route path="tasks/triggered" element={organizerOnly(<TriggeredTasksPage />)} />
        <Route path="calendar" element={<CalendarPage />} />
        <Route
          path="presentations"
          element={
            <Require when={presenters}>
              <PresentationsPage />
            </Require>
          }
        />
        <Route path="presentations/:eventId/rsvp" element={<RsvpPage />} />
        <Route path="events" element={organizerOnly(<EventsPage />)} />
        <Route path="events/venues" element={organizerOnly(<VenuesPage />)} />
        <Route path="events/:eventId" element={organizerOnly(<EventLayout />)}>
          <Route index element={<OverviewTab />} />
          <Route path="presenters" element={<PresentersTab />} />
          <Route path="sessions" element={<SessionsTab />} />
          <Route path="tasks" element={<TasksTab />} />
          <Route path="marketing" element={<MarketingTab />} />
          <Route path="program" element={<ProgramTab />} />
        </Route>
        <Route path="expenses" element={organizerOnly(<ExpensesPage />)} />
        <Route path="site" element={organizerOnly(<SitePage />)} />
        <Route path="contacts" element={organizerOnly(<ContactsPage />)} />
        <Route path="contacts/:userId" element={organizerOnly(<UserDetailPage />)} />
        <Route path="proposals" element={organizerOnly(<ProposalsPage />)} />
        <Route path="proposals/:proposalId" element={organizerOnly(<ProposalDetailPage />)} />
        <Route path="users" element={organizerOnly(<UsersPage />)} />
        <Route path="users/:userId" element={organizerOnly(<UserDetailPage />)} />
        <Route path="audit" element={organizerOnly(<AuditPage />)} />
        <Route path="profile" element={<ProfilePage />} />
        <Route path="settings" element={<SettingsPage />} />
        <Route path="*" element={<NotFoundPage />} />
      </Route>
    </Routes>
  );
}

export function App() {
  return (
    <ToastProvider>
      <AuthProvider>
        <AppRoutes />
      </AuthProvider>
    </ToastProvider>
  );
}
