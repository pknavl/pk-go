import { useCallback } from "react";
import { useSignedIn } from "../auth/AuthContext";
import { listUsers, UserRecord } from "../lib/api";
import { useResource } from "./useResource";

export interface Directory {
  users: UserRecord[];
  organizerIds: string[];
  nameFor: (userId: string) => string;
}

export function buildDirectory(users: UserRecord[], organizerIds: string[]): Directory {
  const names = new Map(users.map((user) => [user.userId, user.displayName]));
  return { users, organizerIds, nameFor: (userId) => names.get(userId) ?? userId };
}

/** The user list, which only organizers may read. */
export function useDirectory() {
  const { api } = useSignedIn();
  // Archived users are still needed to name them on past records.
  const resource = useResource(() => listUsers({ ...api, includeArchived: true }), "", {
    live: ["users", "grants"]
  });
  const nameFor = useCallback(
    (userId: string) =>
      resource.data?.users.find((user) => user.userId === userId)?.displayName ?? userId,
    [resource.data]
  );

  return {
    ...resource,
    users: resource.data?.users ?? [],
    organizerIds: resource.data?.organizerIds ?? [],
    nameFor
  };
}
