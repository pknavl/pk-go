import { Navigate, Route, Routes, useParams } from "react-router";
import { Layout } from "./components/Layout";
import AboutPage from "./pages/AboutPage";
import EventPage from "./pages/EventPage";
import EventsPage from "./pages/EventsPage";
import HomePage from "./pages/HomePage";
import OrganizersPage from "./pages/OrganizersPage";
import PresentPage from "./pages/PresentPage";
import NotFoundPage from "./pages/NotFoundPage";
import SponsorsPage from "./pages/SponsorsPage";

// Addresses from the SquareSpace site, so that old links keep working.
const moved: Record<string, string> = {
  "/home": "/",
  "/what-is-pecha-kucha": "/about",
  "/our-current-sponsors": "/sponsors",
  "/sponsors-2": "/sponsors"
};

/** SquareSpace filed some events under their date: /events/2017/11/30/volume-18. */
function DatedEvent() {
  const { slug = "" } = useParams();
  return <Navigate replace to={`/events/${encodeURIComponent(slug)}`} />;
}

export function App() {
  return (
    <Routes>
      <Route element={<Layout />}>
        <Route index element={<HomePage />} />
        <Route path="events" element={<EventsPage />} />
        <Route path="events/:slug" element={<EventPage />} />
        <Route path="events/:year/:month/:day/:slug" element={<DatedEvent />} />
        <Route path="about" element={<AboutPage />} />
        <Route path="be-a-presenter" element={<PresentPage />} />
        <Route path="sponsors" element={<SponsorsPage />} />
        <Route path="organizers" element={<OrganizersPage />} />
        {Object.entries(moved).map(([from, to]) => (
          <Route key={from} path={from} element={<Navigate replace to={to} />} />
        ))}
        <Route path="*" element={<NotFoundPage />} />
      </Route>
    </Routes>
  );
}
