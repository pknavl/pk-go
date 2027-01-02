import {
  faAnglesLeft,
  faAnglesRight,
  faBars,
  faKeyboard,
  faRightFromBracket,
  faXmark
} from "@fortawesome/free-solid-svg-icons";
import * as Headless from "@headlessui/react";
import clsx from "clsx";
import { Fragment, Suspense, useEffect, useRef, useState } from "react";
import { Outlet, useLocation } from "react-router";
import { useAuth, useSignedIn } from "../auth/AuthContext";
import {
  Dropdown,
  DropdownButton,
  DropdownDivider,
  DropdownItem,
  DropdownLabel,
  DropdownMenu
} from "../components/catalyst/dropdown";
import {
  Sidebar,
  SidebarBody,
  SidebarFooter,
  SidebarHeader,
  SidebarHeading,
  SidebarItem,
  SidebarLabel,
  SidebarSection,
  SidebarSpacer
} from "../components/catalyst/sidebar";
import { ErrorBoundary } from "../components/ErrorBoundary";
import { Link } from "../components/catalyst/link";
import { Logo } from "../components/Logo";
import { useToast } from "../components/toast";
import { Icon, Loading, IconButton } from "../components/ui";
import { gravatarFor, UserAvatar } from "../components/UserAvatar";
import { useResource } from "../hooks/useResource";
import { DATA_CHANGED_EVENT, getMyTaskCount, listEvents } from "../lib/api";
import { accountNav, NavItem, organizerNav, workspaceNav } from "./nav";
import { navEvents, NavEvent } from "./navEvents";
import { ShortcutHelp } from "./ShortcutHelp";
import { Chord, useShortcuts } from "./useShortcuts";

const COLLAPSED_KEY = "pkn.sidebarCollapsed";

function readCollapsed(): boolean {
  try {
    return window.localStorage.getItem(COLLAPSED_KEY) === "true";
  } catch {
    return false;
  }
}

/** The key that follows "g" to reach the target it sits on. */
function KeyHint({ letter, collapsed }: { letter: string; collapsed?: boolean }) {
  return (
    <kbd
      aria-hidden="true"
      data-testid="key-hint"
      className={clsx(
        "grid size-5 shrink-0 place-items-center rounded-md bg-accent font-mono text-xs font-bold text-white dark:text-zinc-950",
        collapsed ? "absolute -top-1 -right-1" : "ml-auto"
      )}
    >
      {letter}
    </kbd>
  );
}

/** Something shown in the navigation, kept up with what is changed and where the user goes. */
function useNavResource<T>(load: () => Promise<T>, live: string[]): T | undefined {
  const { pathname } = useLocation();
  const { data, reload } = useResource(load, "", { live });
  const visited = useRef(pathname);

  useEffect(() => {
    if (visited.current !== pathname) {
      visited.current = pathname;
      void reload();
    }
  }, [pathname, reload]);
  useEffect(() => {
    const changed = () => void reload();
    window.addEventListener(DATA_CHANGED_EVENT, changed);
    return () => window.removeEventListener(DATA_CHANGED_EVENT, changed);
  }, [reload]);

  return data;
}

const within = (pathname: string, href: string) =>
  pathname === href || pathname.startsWith(`${href}/`);

/** The last event and those coming up, listed under Events. */
function EventLinks({
  events,
  collapsed,
  showKeys
}: {
  events: NavEvent[];
  collapsed: boolean;
  showKeys: boolean;
}) {
  const { pathname } = useLocation();

  return events.map((event) => {
    const current = within(pathname, event.href);
    return (
      <SidebarItem
        key={event.eventId}
        href={event.href}
        current={current}
        aria-current={current ? "page" : undefined}
        title={collapsed ? `${event.name} · ${event.date}` : undefined}
      >
        <span
          className={clsx(
            "flex min-w-0 flex-1 items-center gap-2 text-sm/5 font-normal",
            collapsed ? "justify-center" : "pl-8"
          )}
        >
          {/* Folded away, there is only room for the number or the day. */}
          {collapsed ? (
            <>
              <span aria-hidden="true">{event.name.match(/\d+/)?.[0] ?? event.date}</span>
              <span className="sr-only">
                {event.name} {event.date}
              </span>
            </>
          ) : (
            <>
              <span className="min-w-0 flex-1 truncate">{event.name}</span>{" "}
              <span className="shrink-0 text-zinc-500">{event.date}</span>
            </>
          )}
        </span>
        {showKeys && event.shortcut ? (
          <KeyHint letter={event.shortcut} collapsed={collapsed} />
        ) : null}
      </SidebarItem>
    );
  });
}

function CountBadge({ count, collapsed }: { count: number; collapsed: boolean }) {
  return (
    <span
      className={clsx(
        "grid h-5 min-w-5 shrink-0 place-items-center rounded-full bg-accent px-1.5 text-xs font-bold text-white dark:text-zinc-950",
        collapsed ? "absolute -top-1 -right-1" : "ml-auto"
      )}
    >
      {count > 99 ? "99+" : count}
      <span className="sr-only"> open</span>
    </span>
  );
}

function NavSection({
  heading,
  items,
  collapsed,
  chord = null,
  events = [],
  counts = {}
}: {
  heading?: string;
  items: NavItem[];
  collapsed: boolean;
  chord?: Chord;
  events?: NavEvent[];
  counts?: Record<string, number>;
}) {
  const { pathname } = useLocation();

  if (items.length === 0) {
    return null;
  }

  return (
    <SidebarSection>
      {heading && !collapsed ? <SidebarHeading>{heading}</SidebarHeading> : null}
      {items.map((item) => {
        const listed = item.href === "/events" ? events : [];
        // An event listed below is marked there instead.
        const current =
          item.href === "/"
            ? pathname === "/"
            : within(pathname, item.href) && !listed.some((e) => within(pathname, e.href));
        // Once "e" is pressed, only the ways on from it are marked.
        const hint = chord === "go" || (chord === "events" && item.href === "/events");
        const link = (
          <SidebarItem
            key={item.href}
            href={item.href}
            current={current}
            aria-current={current ? "page" : undefined}
            title={collapsed ? item.name : undefined}
          >
            <Icon icon={item.icon} />
            <SidebarLabel className={collapsed ? "sr-only" : undefined}>{item.name}</SidebarLabel>
            {/* The key hint takes the badge's place while it shows. */}
            {hint ? (
              <KeyHint letter={item.shortcut} collapsed={collapsed} />
            ) : counts[item.href] ? (
              <CountBadge count={counts[item.href]!} collapsed={collapsed} />
            ) : null}
          </SidebarItem>
        );
        return listed.length === 0 ? (
          link
        ) : (
          <Fragment key={item.href}>
            {link}
            <EventLinks events={listed} collapsed={collapsed} showKeys={chord === "events"} />
          </Fragment>
        );
      })}
    </SidebarSection>
  );
}

function SidebarContent({
  openTasks,
  events,
  collapsed,
  chord = null,
  onToggle,
  onShortcuts
}: {
  openTasks: number;
  events: NavEvent[];
  collapsed: boolean;
  chord?: Chord;
  onToggle?: () => void;
  onShortcuts: () => void;
}) {
  const { me, access } = useSignedIn();
  const { signOut } = useAuth();
  const toast = useToast();

  return (
    <Sidebar aria-label="Main">
      <SidebarHeader className={collapsed ? "items-center gap-2 !px-2" : undefined}>
        <div className={clsx("flex items-center gap-3", collapsed && "flex-col")}>
          <Link
            href="/"
            aria-label="PK GO home"
            className={clsx(
              "flex items-center gap-3 rounded-lg",
              !collapsed && "min-w-0 flex-1",
              !collapsed && !onToggle && "mr-10"
            )}
          >
            <Logo />
            {collapsed ? null : <span className="text-xl/6 font-bold text-accent">PK GO</span>}
          </Link>
          {onToggle ? (
            <IconButton
              onClick={onToggle}
              aria-expanded={!collapsed}
              aria-label={collapsed ? "Expand navigation" : "Collapse navigation"}
            >
              <Icon icon={collapsed ? faAnglesRight : faAnglesLeft} />
            </IconButton>
          ) : null}
        </div>
      </SidebarHeader>

      <SidebarBody className={collapsed ? "!px-2 [&_a]:justify-center" : undefined}>
        <NavSection
          items={workspaceNav.filter((item) => item.show(access))}
          collapsed={collapsed}
          chord={chord}
          counts={{ "/tasks": openTasks }}
        />
        <NavSection
          heading="Organize"
          items={organizerNav.filter((item) => item.show(access))}
          collapsed={collapsed}
          chord={chord}
          events={events}
        />
        <SidebarSpacer />
      </SidebarBody>

      <SidebarFooter className={clsx("relative", collapsed && "!px-2")}>
        {/* The account pages share one button, so their hints are named. */}
        {chord === "go" ? (
          <ul
            aria-hidden="true"
            className={clsx(
              "absolute bottom-full z-10 mb-1 w-44 space-y-2 rounded-lg bg-white p-3 text-sm font-medium shadow-lg ring-1 ring-zinc-950/10 dark:bg-zinc-800 dark:ring-white/10",
              collapsed ? "left-2" : "left-4"
            )}
          >
            {accountNav.map((item) => (
              <li key={item.href} className="flex items-center gap-3">
                {item.name}
                <KeyHint letter={item.shortcut} />
              </li>
            ))}
          </ul>
        ) : null}
        <Dropdown>
          <DropdownButton as={SidebarItem} aria-label="Account menu">
            <span className="flex min-w-0 items-center gap-3">
              <UserAvatar
                person={me.user}
                src={me.user.photoUrl}
                gravatar={gravatarFor(me.user)}
                className={collapsed ? "size-8" : undefined}
              />
              <span className={clsx("min-w-0 text-left", collapsed && "sr-only")}>
                <span className="block truncate text-sm/5 font-medium">{me.user.displayName}</span>
                <span className="block truncate text-xs/5 font-normal text-zinc-500">
                  {me.user.email}
                </span>
              </span>
            </span>
          </DropdownButton>
          <DropdownMenu className="min-w-60 z-50" anchor="top start">
            {accountNav.map((item) => (
              <DropdownItem key={item.href} href={item.href}>
                <Icon icon={item.icon} />
                <DropdownLabel>{item.name}</DropdownLabel>
              </DropdownItem>
            ))}
            <DropdownItem onClick={onShortcuts}>
              <Icon icon={faKeyboard} />
              <DropdownLabel>Keyboard shortcuts</DropdownLabel>
            </DropdownItem>
            <DropdownDivider />
            <DropdownItem onClick={() => void signOut().catch(toast.error)}>
              <Icon icon={faRightFromBracket} />
              <DropdownLabel>Sign Out</DropdownLabel>
            </DropdownItem>
          </DropdownMenu>
        </Dropdown>
      </SidebarFooter>
    </Sidebar>
  );
}

export function AppShell() {
  const { api, access } = useSignedIn();
  const { pathname } = useLocation();
  const [collapsed, setCollapsed] = useState(readCollapsed);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);
  const items = [...workspaceNav, ...organizerNav, ...accountNav].filter((item) =>
    item.show(access)
  );
  const openHelp = () => {
    setDrawerOpen(false);
    setHelpOpen(true);
  };

  const openTasks =
    useNavResource(() => getMyTaskCount(api), ["tasks", "events", "grants"])?.count ?? 0;
  const listed = useNavResource(
    async () => (access.isOrganizer ? listEvents(api) : undefined),
    ["events"]
  );
  const events = navEvents(listed?.events ?? []);
  const chord = useShortcuts(items, openHelp, events);

  useEffect(() => {
    setDrawerOpen(false);
    window.scrollTo?.(0, 0);
  }, [pathname]);

  function toggle() {
    setCollapsed((current) => {
      try {
        window.localStorage.setItem(COLLAPSED_KEY, String(!current));
      } catch {
        // The preference just won't be remembered.
      }
      return !current;
    });
  }

  return (
    <div className="relative isolate flex min-h-svh w-full max-lg:flex-col">
      <a
        href="#content"
        className="sr-only z-50 rounded-lg bg-white px-3 py-2 text-sm text-zinc-950 focus:not-sr-only focus:fixed focus:top-2 focus:left-2"
      >
        Skip to content
      </a>

      <div
        className={clsx(
          "fixed inset-y-0 left-0 transition-[width] max-lg:hidden",
          collapsed ? "w-18" : "w-64"
        )}
      >
        <SidebarContent
          openTasks={openTasks}
          events={events}
          collapsed={collapsed}
          chord={chord}
          onToggle={toggle}
          onShortcuts={openHelp}
        />
      </div>

      <Headless.Dialog
        open={drawerOpen}
        onClose={setDrawerOpen}
        className="relative z-40 lg:hidden"
      >
        <Headless.DialogBackdrop className="fixed inset-0 bg-black/30" />
        <Headless.DialogPanel className="fixed inset-y-0 w-full max-w-80 p-2">
          <div className="relative flex h-full flex-col rounded-lg bg-white shadow-xs ring-1 ring-zinc-950/5 dark:bg-zinc-900 dark:ring-white/10">
            {/* Catalyst buttons are position: relative, so the wrapper does the placing. */}
            <div className="absolute top-4 right-3 z-10">
              <IconButton aria-label="Close navigation" onClick={() => setDrawerOpen(false)}>
                <Icon icon={faXmark} />
              </IconButton>
            </div>
            <SidebarContent
              openTasks={openTasks}
              events={events}
              collapsed={false}
              onShortcuts={openHelp}
            />
          </div>
        </Headless.DialogPanel>
      </Headless.Dialog>

      <header className="flex items-center gap-3 px-4 py-2.5 lg:hidden">
        <IconButton aria-label="Open navigation" onClick={() => setDrawerOpen(true)}>
          <Icon icon={faBars} />
        </IconButton>
        <Link
          href="/"
          aria-label="PK GO home"
          className="flex min-w-0 items-center gap-3 rounded-lg"
        >
          <Logo className="size-8" />
          <span className="truncate text-lg font-bold text-accent">PK GO</span>
        </Link>
      </header>

      <main
        id="content"
        className={clsx(
          "flex min-w-0 flex-1 flex-col pb-2 transition-[padding] lg:pt-2 lg:pr-2",
          collapsed ? "lg:pl-18" : "lg:pl-64"
        )}
      >
        <div className="grow p-4 sm:p-6 lg:rounded-lg lg:bg-white lg:p-10 lg:shadow-xs lg:ring-1 lg:ring-zinc-950/5 dark:lg:bg-zinc-900 dark:lg:ring-white/10">
          <div className="mx-auto max-w-6xl">
            {/* Keyed so that moving to another page clears a failure. An event's tabs are one
                page, which keeps whether it is unlocked and what is being typed. */}
            <ErrorBoundary key={pathname.replace(/^(\/events\/(?!venues)[^/]+)\/.*$/, "$1")}>
              <Suspense fallback={<Loading what="Loading page" />}>
                <Outlet />
              </Suspense>
            </ErrorBoundary>
          </div>
        </div>
      </main>

      <ShortcutHelp open={helpOpen} onClose={() => setHelpOpen(false)} items={items} />
    </div>
  );
}
