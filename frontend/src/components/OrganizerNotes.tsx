import { useState } from "react";
import { useSignedIn } from "../auth/AuthContext";
import { useAction } from "../hooks/useAction";
import { useResource } from "../hooks/useResource";
import { addUserComment, listUserComments } from "../lib/api";
import { formatDateTime } from "../lib/dates";
import { Button } from "./catalyst/button";
import { Field, Label } from "./catalyst/fieldset";
import { Textarea } from "./catalyst/textarea";
import { Loaded, Panel } from "./ui";

/** What organizers have written about a person, which only organizers see. */
export function OrganizerNotes({
  userId,
  nameFor
}: {
  userId: string;
  nameFor: (userId: string) => string;
}) {
  const { api } = useSignedIn();
  const { busy, run } = useAction();
  const [comment, setComment] = useState("");
  const resource = useResource(() => listUserComments({ ...api, userId }), userId);

  return (
    <Panel title="Organizer notes">
      <form
        onSubmit={(submitted) => {
          submitted.preventDefault();
          void run(async () => {
            await addUserComment({
              ...api,
              userId,
              body: { body: comment.trim(), visibility: "organizer_only" }
            });
            setComment("");
            await resource.reload();
            return "Comment added";
          });
        }}
      >
        <Field>
          <Label>Note</Label>
          <Textarea value={comment} onChange={(e) => setComment(e.target.value)} />
        </Field>
        <Button type="submit" className="mt-3" disabled={busy || !comment.trim()}>
          Add Comment
        </Button>
      </form>
      <Loaded resource={resource}>
        {({ comments }) => (
          <ul className="mt-6 divide-y divide-zinc-950/5 dark:divide-white/5">
            {comments.map((entry) => (
              <li key={entry.commentId} className="py-3 text-sm/6">
                <p className="whitespace-pre-wrap">{entry.body}</p>
                <p className="text-zinc-500">
                  {nameFor(entry.authorUserId)} · {formatDateTime(entry.createdAt)}
                </p>
              </li>
            ))}
          </ul>
        )}
      </Loaded>
    </Panel>
  );
}
