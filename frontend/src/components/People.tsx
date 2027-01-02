import clsx from "clsx";
import type { UserRecord } from "../lib/api";
import { Tip } from "./Tip";
import { gravatarFor, UserAvatar } from "./UserAvatar";

/** Small pictures standing in for names, each of which gives the name when asked. */
export function People({
  userIds,
  users,
  className
}: {
  userIds: string[];
  users: UserRecord[];
  className?: string;
}) {
  return (
    <span className={clsx("flex flex-wrap gap-1", className)}>
      {userIds.map((userId) => {
        const user = users.find((entry) => entry.userId === userId);
        // "system" is nobody to draw.
        if (!user && userId === "system") {
          return <span key={userId}>{userId}</span>;
        }

        // Someone the viewer may not look up gets a silhouette.
        const fullName = [user?.firstName, user?.lastName].filter(Boolean).join(" ");
        const name = user ? fullName || user.displayName : "Someone else";

        return (
          <Tip
            key={userId}
            label={name}
            content={name}
            className="rounded-full focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
          >
            <UserAvatar
              person={user}
              src={user?.photoUrl}
              gravatar={user ? gravatarFor(user) : undefined}
              className="size-7 text-xs"
            />
          </Tip>
        );
      })}
    </span>
  );
}
