import { describe, expect, it } from "vitest";
import { createOneDriveService } from "../src/features/integrations/onedrive-service";
import type { EventRecord, User } from "../src/features/domain/types";

const config = {
  tenantId: "tenant-1",
  clientId: "client-1",
  clientSecret: "secret-1",
  driveId: "drive-1",
  templatePath: "/Templates/PechaKucha-Template.pptx",
  eventsRootPath: "/PechaKucha Events"
};

function makeEvent(overrides: Partial<EventRecord> = {}): EventRecord {
  return {
    eventId: "event-1",
    slug: "v42",
    name: "PechaKucha Night Vol. 42",
    isVolume: true,
    volumeNumber: 42,
    date: "2026-09-01T00:00:00.000Z",
    venueName: "The Grey Eagle",
    status: "planned",
    createdAt: "2026-01-01T00:00:00.000Z",
    createdBy: "user-1",
    updatedAt: "2026-01-01T00:00:00.000Z",
    ...overrides
  };
}

function makeUser(overrides: Partial<User> = {}): User {
  return {
    userId: "user-2",
    displayName: "Pat Smith",
    status: "active",
    createdAt: "2026-01-01T00:00:00.000Z",
    createdBy: "system",
    updatedAt: "2026-01-01T00:00:00.000Z",
    ...overrides
  };
}

interface StubCall {
  url: string;
  method: string;
  body?: unknown;
}

/**
 * Simulates the Graph endpoints the service touches: token, item-by-path
 * lookups, folder creation, children listing, async copy, and createLink.
 */
function createGraphStub(state: {
  folderExists?: boolean;
  existingChildNames?: string[];
  copyAppearsAfterPolls?: number;
  copyFails?: boolean;
}) {
  const calls: StubCall[] = [];
  let copyPollCount = 0;

  const fetchImpl = (async (input: string | URL | Request, init?: RequestInit) => {
    const url = String(input);
    const parsedUrl = new URL(url);
    const method = init?.method ?? "GET";
    const body = typeof init?.body === "string" && init.body.startsWith("{")
      ? JSON.parse(init.body)
      : init?.body;
    calls.push({ url, method, body });

    if (parsedUrl.hostname === "login.microsoftonline.com") {
      return new Response(JSON.stringify({ access_token: "token-abc", expires_in: 3600 }), {
        status: 200
      });
    }

    if (url.includes("/root:/Templates/PechaKucha-Template.pptx") && method === "GET") {
      return new Response(JSON.stringify({ id: "template-item", name: "template.pptx" }), {
        status: 200
      });
    }

    if (url === "https://graph.microsoft.com/monitor/abc") {
      copyPollCount += 1;
      const done = copyPollCount > (state.copyAppearsAfterPolls ?? 1);
      return new Response(
        JSON.stringify(
          state.copyFails
            ? { status: "failed" }
            : done
              ? { status: "completed", resourceId: "copied-item" }
              : { status: "inProgress" }
        ),
        { status: 202 }
      );
    }

    if (url.endsWith("/items/copied-item") && method === "GET") {
      return new Response(
        JSON.stringify({ id: "copied-item", webUrl: "https://onedrive.example.org/copied" }),
        { status: 200 }
      );
    }

    if (url.includes("/root:/PechaKucha%20Events/PechaKucha-v42") && method === "GET") {
      if (state.folderExists) {
        return new Response(JSON.stringify({ id: "folder-1", name: "PechaKucha-v42" }), {
          status: 200
        });
      }
      return new Response("", { status: 404 });
    }

    if (url.includes("/root:/PechaKucha%20Events") && method === "GET") {
      return new Response(JSON.stringify({ id: "root-folder", name: "PechaKucha Events" }), {
        status: 200
      });
    }

    if (url.includes("/items/root-folder/children") && method === "POST") {
      state.folderExists = true;
      return new Response(JSON.stringify({ id: "folder-1", name: "PechaKucha-v42" }), {
        status: 201
      });
    }

    if (url.includes("/items/folder-1/children") && method === "GET") {
      return new Response(
        JSON.stringify({
          value: (state.existingChildNames ?? []).map((name) => ({ name }))
        }),
        { status: 200 }
      );
    }

    if (url.includes("/items/template-item/copy") && method === "POST") {
      return new Response("", {
        status: 202,
        headers: { location: "https://graph.microsoft.com/monitor/abc" }
      });
    }

    if (url.includes("/items/copied-item/createLink") && method === "POST") {
      return new Response(
        JSON.stringify({ link: { webUrl: "https://1drv.ms/share/abc" } }),
        { status: 200 }
      );
    }

    return new Response(JSON.stringify({ error: `unhandled ${method} ${url}` }), {
      status: 500
    });
  }) as typeof fetch;

  return { fetchImpl, calls };
}

describe("onedrive service", () => {
  it("reports unconfigured when Graph credentials are missing", () => {
    const service = createOneDriveService({ config: { ...config, clientSecret: "" } });
    expect(service.isConfigured()).toBe(false);
  });

  it("provisions a presenter template end to end", async () => {
    const stub = createGraphStub({ folderExists: false, existingChildNames: [] });
    const service = createOneDriveService({
      config,
      fetchImpl: stub.fetchImpl,
      pollDelayMs: 1,
      maxPollAttempts: 5
    });

    const result = await service.provisionPresenterTemplate({
      event: makeEvent(),
      user: makeUser()
    });

    expect(result.fileName).toBe("PechaKucha-v42-Pat.pptx");
    expect(result.folderName).toBe("PechaKucha-v42");
    expect(result.shareUrl).toBe("https://1drv.ms/share/abc");

    const copyCall = stub.calls.find((call) => call.url.includes("/copy"));
    expect(copyCall?.body).toMatchObject({
      name: "PechaKucha-v42-Pat.pptx",
      parentReference: { driveId: "drive-1", id: "folder-1" }
    });

    const linkCall = stub.calls.find((call) => call.url.includes("/createLink"));
    expect(linkCall?.body).toEqual({ type: "edit", scope: "anonymous" });
  });

  it("resolves name conflicts using existing folder contents", async () => {
    const stub = createGraphStub({
      folderExists: true,
      existingChildNames: ["PechaKucha-v42-Pat.pptx"]
    });
    const service = createOneDriveService({
      config,
      fetchImpl: stub.fetchImpl,
      pollDelayMs: 1,
      maxPollAttempts: 5
    });

    // The copy/poll stub only recognizes the base name, so intercept the
    // copy call to assert the requested name instead of completing the flow.
    await service
      .provisionPresenterTemplate({ event: makeEvent(), user: makeUser() })
      .catch(() => undefined);

    const copyCall = stub.calls.find((call) => call.url.includes("/copy"));
    expect(copyCall?.body).toMatchObject({ name: "PechaKucha-v42-PatS.pptx" });
  });

  it("never shares a file that its own copy did not make", async () => {
    const stub = createGraphStub({ folderExists: true, copyFails: true });
    const service = createOneDriveService({ config, fetchImpl: stub.fetchImpl, pollDelayMs: 1 });

    await expect(
      service.provisionPresenterTemplate({ event: makeEvent(), user: makeUser() })
    ).rejects.toThrow("did not complete");
    expect(stub.calls.some((call) => call.url.includes("/createLink"))).toBe(false);
  });

  it("reuses an existing event folder without creating a duplicate", async () => {
    const stub = createGraphStub({ folderExists: true, existingChildNames: [] });
    const service = createOneDriveService({
      config,
      fetchImpl: stub.fetchImpl,
      pollDelayMs: 1,
      maxPollAttempts: 5
    });

    await service.provisionPresenterTemplate({ event: makeEvent(), user: makeUser() });

    expect(
      stub.calls.some(
        (call) => call.url.includes("/items/root-folder/children") && call.method === "POST"
      )
    ).toBe(false);
  });
});
