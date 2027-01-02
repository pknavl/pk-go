# Live updates and drafts

## Live updates

Open pages are told what changed, and fetch it again through the normal API. A signal never
carries record data.

1. The app table has a stream (`serverless/infra`).
2. The `signalChanges` function in `serverless/app` reads it, so every writer is covered
   (organizers, participants, the public proposal form, scheduled jobs) and no write waits.
3. For each changed record it works out who may see it (`features/realtime/signals.ts`), looks up
   their connections by key, and posts `{ "type": "changed", "kinds": [...], "keys": [...] }`.
   `keys` name records to read by key, so a lagging index does not give a stale answer.
4. The app (`frontend/src/lib/live.ts`) keeps one connection per tab, and refetches whatever is on
   screen that watches those kinds (`useResource(..., { live: [...] })`). After a reconnection it
   refetches everything watched.

It is best effort. A failed signal is logged and dropped (one retry, nothing older than a minute),
and never affects the write. Deactivated people, and connections opened before their sessions were
revoked, are sent nothing.

When adding a kind of record that people are shown, add it to `signalKinds`, to the
`filterPatterns` of `signalChanges` in `serverless/app/serverless.yml`, to `audienceOf` if anyone
but organizers may see it, and to the `live` list of the pages that show it.

API Gateway closes a connection idle for 10 minutes, so the app pings every 5; the `$default` route
answers. It closes any connection after 2 hours, and the app reconnects. Without
`VITE_APP_WS_URL` the app works as before, without live updates.

## Drafts

What is typed and not saved is kept in `localStorage` (`shared/src/drafts.ts`), so it survives a
refresh, navigation, fresh data and a lost connection. Use `useDraft` for any new form.

- Only fields that differ from the saved record are kept; the others follow the record.
- Kept per signed-in user and record, for 7 days (1 day on the website's proposal form).
- Cleared when the server confirms a save, on discarding, and when the person chooses to sign out.
  An expired or revoked session keeps them for the next time that person signs in.
- Never give it passwords, one-time codes or file contents.
- The browser warns on leaving only if storage refused and the draft is held in memory.
