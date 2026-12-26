import { useOutletContext } from "react-router";
import type { Directory } from "../../hooks/useDirectory";
import type { EventDashboard } from "../../lib/api";

export interface EventContext extends Directory {
  eventId: string;
  dashboard: EventDashboard;
  reload: () => Promise<void>;
}

export const useEventContext = () => useOutletContext<EventContext>();
