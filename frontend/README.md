# Frontend

The operations app: a React single-page app built with Vite, TypeScript, Tailwind CSS 4 and the
Tailwind Plus Catalyst components, deployed to S3 + CloudFront.

## Layout

- `src/App.tsx`: routes. Each page is lazy-loaded.
- `src/layout/`: app shell, navigation (`nav.ts` says who sees what) and keyboard shortcuts.
- `src/pages/`: one file per page; `pages/events/` holds the tabs of an event.
- `src/components/catalyst/`: vendored from the Tailwind Plus Catalyst kit and subject to the
  [Tailwind Plus license](https://tailwindcss.com/plus/license). Only `link.tsx` is modified.
- `src/components/Logo.tsx` and `public/logo.svg`: the application logo and browser tab icon.
- `src/lib/`: API client, sign-in, and helpers for dates, money, tasks and the calendar.

Hiding a page is a convenience only. The API enforces permissions.

Press `?` in the app to list the keyboard shortcuts.

## Environment Variables

Required for build/runtime:

- `VITE_APP_API_URL`
- `VITE_APP_WS_URL`
- `VITE_COGNITO_USER_POOL_ID`
- `VITE_COGNITO_APP_CLIENT_ID`
- `VITE_AWS_REGION`
- `VITE_WEBSITE_URL` (the public website, for links to published programs)

## Commands

```bash
npm run dev --workspace @pkgo/frontend
npm run lint --workspace @pkgo/frontend
npm run typecheck --workspace @pkgo/frontend
npm run test --workspace @pkgo/frontend
npm run build --workspace @pkgo/frontend
```
