import { useOutletContext } from "react-router";
import type { Directory } from "../../hooks/useDirectory";
import type { EventDashboard } from "../../lib/api";

export interface EventContext extends Directory {
  eventId: string;
  dashboard: EventDashboard;
  reload: () => Promise<void>;
  /** A past event that hasn't been unlocked, so nothing on it should change. */
  locked: boolean;
}

export const useEventContext = () => useOutletContext<EventContext>();
