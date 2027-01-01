import { useOutletContext } from "react-router";
import type { Directory } from "../../hooks/useDirectory";
import type { EventDashboard } from "../../lib/api";
import type { Drafts } from "./drafts";

export interface EventContext extends Directory {
  eventId: string;
  dashboard: EventDashboard;
  reload: () => Promise<void>;
  /** A past event that hasn't been unlocked, so nothing on it should change. */
  locked: boolean;
  /** Whether the event's details are fields just now. */
  editing: boolean;
  drafts: Drafts;
  doneEditing: () => void;
}

export const useEventContext = () => useOutletContext<EventContext>();
