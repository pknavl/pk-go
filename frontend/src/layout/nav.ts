import type { IconDefinition } from "@fortawesome/fontawesome-svg-core";
import {
  faAddressBook,
  faCalendarDays,
  faClockRotateLeft,
  faGear,
  faGlobe,
  faHouse,
  faLightbulb,
  faListCheck,
  faPersonChalkboard,
  faReceipt,
  faTicket,
  faUser,
  faUsers
} from "@fortawesome/free-solid-svg-icons";
import type { Access } from "../lib/access";

export interface NavItem {
  name: string;
  href: string;
  icon: IconDefinition;
  /** The second key of the "g then ..." shortcut. */
  shortcut: string;
  show: (access: Access) => boolean;
}

const everyone = () => true;
const presenters = (access: Access) => access.isPresenter;
const organizers = (access: Access) => access.isOrganizer;

export const workspaceNav: NavItem[] = [
  { name: "Home", href: "/", icon: faHouse, shortcut: "h", show: everyone },
  { name: "Tasks", href: "/tasks", icon: faListCheck, shortcut: "t", show: everyone },
  { name: "Calendar", href: "/calendar", icon: faCalendarDays, shortcut: "a", show: everyone },
  {
    name: "Presentations",
    href: "/presentations",
    icon: faPersonChalkboard,
    shortcut: "r",
    show: presenters
  }
];

export const organizerNav: NavItem[] = [
  { name: "Events", href: "/events", icon: faTicket, shortcut: "e", show: organizers },
  { name: "Proposals", href: "/proposals", icon: faLightbulb, shortcut: "o", show: organizers },
  { name: "Expenses", href: "/expenses", icon: faReceipt, shortcut: "x", show: organizers },
  { name: "Website", href: "/site", icon: faGlobe, shortcut: "w", show: organizers },
  { name: "Contacts", href: "/contacts", icon: faAddressBook, shortcut: "c", show: organizers },
  { name: "Users & Access", href: "/users", icon: faUsers, shortcut: "u", show: organizers },
  { name: "Audit Log", href: "/audit", icon: faClockRotateLeft, shortcut: "l", show: organizers }
];

/** Reached from the account menu, not the navigation list. */
export const accountNav: NavItem[] = [
  { name: "Profile", href: "/profile", icon: faUser, shortcut: "p", show: everyone },
  { name: "Settings", href: "/settings", icon: faGear, shortcut: "s", show: everyone }
];
