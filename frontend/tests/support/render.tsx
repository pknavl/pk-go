import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { vi } from "vitest";
import { App } from "../../src/App";
import apiMock from "./apiMock";
import authMock from "./authMock";

type Role = "admin" | "organizer" | "presenter" | "emcee" | "volunteer";

export function grant(role: Role, eventId?: string) {
  const kind = role === "admin" || role === "organizer" ? "org" : "event";
  const scope = kind === "event" ? (eventId ?? "event-1") : undefined;
  return {
    grantId: [kind, scope, role].filter(Boolean).join(":"),
    userId: "user-1",
    kind,
    role,
    eventId: scope,
    grantedAt: "2026-01-01T00:00:00.000Z",
    grantedBy: "system"
  };
}

export function resetMocks() {
  vi.resetAllMocks();
  window.localStorage.clear();
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => new Response(null, { status: 200 }))
  );
}

/** Makes the signed-in user hold exactly these grants. */
export async function signInAs(grants: ReturnType<typeof grant>[], user: object = {}) {
  const me = await apiMock.getMe();
  apiMock.getMe.mockResolvedValue({
    ...me,
    user: { ...me.user, ...user },
    grants
  } as typeof me);
}

export function signedOut() {
  authMock.getSessionIdentity.mockRejectedValueOnce(new Error("No active session"));
}

export function renderApp(path = "/") {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <App />
    </MemoryRouter>
  );
}

export const heading = (name: string | RegExp) => screen.findByRole("heading", { name });
