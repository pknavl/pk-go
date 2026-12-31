import type { EventRecord, User } from "../domain/types";
import { eventVolumeLabel, presentationFileName } from "./onedrive-naming";

export interface OneDriveConfig {
  tenantId: string;
  clientId: string;
  clientSecret: string;
  driveId: string;
  templatePath: string;
  eventsRootPath: string;
}

export interface ProvisionedTemplate {
  fileName: string;
  folderName: string;
  itemId: string;
  shareUrl: string;
  webUrl?: string;
}

export interface OneDriveService {
  isConfigured(): boolean;
  provisionPresenterTemplate(input: {
    event: EventRecord;
    user: User;
  }): Promise<ProvisionedTemplate>;
  lastModifiedAt?(itemId: string): Promise<string | undefined>;
}

interface DriveItem {
  id?: string;
  name?: string;
  webUrl?: string;
  folder?: unknown;
}

function readConfigFromEnv(): Partial<OneDriveConfig> {
  return {
    tenantId: process.env.MSGRAPH_TENANT_ID?.trim(),
    clientId: process.env.MSGRAPH_CLIENT_ID?.trim(),
    clientSecret: process.env.MSGRAPH_CLIENT_SECRET?.trim(),
    driveId: process.env.ONEDRIVE_DRIVE_ID?.trim(),
    templatePath: process.env.ONEDRIVE_TEMPLATE_PATH?.trim(),
    eventsRootPath: process.env.ONEDRIVE_EVENTS_ROOT_PATH?.trim() || "/PechaKucha Events"
  };
}

function encodeDrivePath(path: string): string {
  return path
    .split("/")
    .filter(Boolean)
    .map((segment) => encodeURIComponent(segment))
    .join("/");
}

const GRAPH_BASE = "https://graph.microsoft.com/v1.0";

export function createOneDriveService(
  options: {
    config?: Partial<OneDriveConfig>;
    fetchImpl?: typeof fetch;
    /** Delay between copy-status polls; injectable for tests. */
    pollDelayMs?: number;
    maxPollAttempts?: number;
  } = {}
): OneDriveService {
  const config = { ...readConfigFromEnv(), ...options.config };
  const fetchImpl = options.fetchImpl ?? fetch;
  const pollDelayMs = options.pollDelayMs ?? 750;
  const maxPollAttempts = options.maxPollAttempts ?? 20;

  const configured = Boolean(
    config.tenantId &&
    config.clientId &&
    config.clientSecret &&
    config.driveId &&
    config.templatePath
  );

  let cachedToken: { value: string; expiresAt: number } | undefined;

  async function getAccessToken(): Promise<string> {
    if (cachedToken && cachedToken.expiresAt > Date.now() + 30_000) {
      return cachedToken.value;
    }

    const response = await fetchImpl(
      `https://login.microsoftonline.com/${config.tenantId}/oauth2/v2.0/token`,
      {
        method: "POST",
        headers: { "content-type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({
          grant_type: "client_credentials",
          client_id: config.clientId!,
          client_secret: config.clientSecret!,
          scope: "https://graph.microsoft.com/.default"
        }).toString()
      }
    );

    if (!response.ok) {
      throw new Error(`Microsoft Graph auth failed (${response.status})`);
    }

    const payload = (await response.json()) as { access_token?: string; expires_in?: number };
    if (!payload.access_token) {
      throw new Error("Microsoft Graph auth response had no access token");
    }

    cachedToken = {
      value: payload.access_token,
      expiresAt: Date.now() + (payload.expires_in ?? 3600) * 1000
    };
    return cachedToken.value;
  }

  async function graphRequest(path: string, init?: RequestInit): Promise<Response> {
    const token = await getAccessToken();
    return fetchImpl(`${GRAPH_BASE}${path}`, {
      ...init,
      headers: {
        authorization: `Bearer ${token}`,
        ...(init?.body ? { "content-type": "application/json" } : {}),
        ...(init?.headers ?? {})
      }
    });
  }

  function drivePathUrl(path: string): string {
    const encoded = encodeDrivePath(path);
    return `/drives/${config.driveId}/root:/${encoded}`;
  }

  async function getItemByPath(path: string): Promise<DriveItem | undefined> {
    const response = await graphRequest(drivePathUrl(path));
    if (response.status === 404) {
      return undefined;
    }
    if (!response.ok) {
      throw new Error(`OneDrive lookup failed for '${path}' (${response.status})`);
    }
    return (await response.json()) as DriveItem;
  }

  async function ensureFolder(parentPath: string, folderName: string): Promise<DriveItem> {
    const fullPath = `${parentPath}/${folderName}`;
    const existing = await getItemByPath(fullPath);
    if (existing?.id) {
      return existing;
    }

    const parent = await getItemByPath(parentPath);
    const createUrl = parent?.id
      ? `/drives/${config.driveId}/items/${parent.id}/children`
      : `${drivePathUrl(parentPath)}:/children`;

    const response = await graphRequest(createUrl, {
      method: "POST",
      body: JSON.stringify({
        name: folderName,
        folder: {},
        "@microsoft.graph.conflictBehavior": "fail"
      })
    });

    if (response.status === 409) {
      const raced = await getItemByPath(fullPath);
      if (raced?.id) {
        return raced;
      }
    }

    if (!response.ok) {
      throw new Error(`OneDrive folder create failed for '${fullPath}' (${response.status})`);
    }

    return (await response.json()) as DriveItem;
  }

  async function listChildNames(folderId: string): Promise<string[]> {
    const names: string[] = [];
    let url: string | undefined =
      `/drives/${config.driveId}/items/${folderId}/children?$select=name&$top=200`;

    while (url) {
      const response: Response = await graphRequest(url);
      if (!response.ok) {
        throw new Error(`OneDrive folder listing failed (${response.status})`);
      }
      const payload = (await response.json()) as {
        value?: Array<{ name?: string }>;
        "@odata.nextLink"?: string;
      };
      for (const item of payload.value ?? []) {
        if (item.name) {
          names.push(item.name);
        }
      }
      url = payload["@odata.nextLink"]
        ? payload["@odata.nextLink"].replace(GRAPH_BASE, "")
        : undefined;
    }

    return names;
  }

  function sleep(ms: number): Promise<void> {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }

  async function copyTemplateInto(input: {
    targetFolderId: string;
    fileName: string;
  }): Promise<DriveItem> {
    const template = await getItemByPath(config.templatePath!);
    if (!template?.id) {
      throw new Error(`OneDrive template '${config.templatePath}' was not found`);
    }

    const response = await graphRequest(`/drives/${config.driveId}/items/${template.id}/copy`, {
      method: "POST",
      body: JSON.stringify({
        parentReference: {
          driveId: config.driveId,
          id: input.targetFolderId
        },
        name: input.fileName
      })
    });

    const monitor = response.headers.get("location");
    if (response.status !== 202 || !monitor) {
      throw new Error(`OneDrive template copy failed (${response.status})`);
    }

    // Follow this copy, not the name: someone else's file may have taken the name meanwhile.
    for (let attempt = 0; attempt < maxPollAttempts; attempt += 1) {
      // The monitor address carries its own authorization, and refuses ours.
      const progress = (await (await fetchImpl(monitor)).json()) as {
        status?: string;
        resourceId?: string;
      };
      if (progress.status === "failed") {
        break;
      }
      if (progress.status === "completed" && progress.resourceId) {
        const copied = await graphRequest(`/drives/${config.driveId}/items/${progress.resourceId}`);
        if (!copied.ok) {
          throw new Error(`OneDrive lookup failed (${copied.status})`);
        }
        return (await copied.json()) as DriveItem;
      }
      await sleep(pollDelayMs);
    }

    throw new Error(`OneDrive template copy did not complete for '${input.fileName}'`);
  }

  async function createAnonymousEditLink(itemId: string): Promise<string> {
    const response = await graphRequest(`/drives/${config.driveId}/items/${itemId}/createLink`, {
      method: "POST",
      body: JSON.stringify({ type: "edit", scope: "anonymous" })
    });

    if (!response.ok) {
      throw new Error(`OneDrive share link creation failed (${response.status})`);
    }

    const payload = (await response.json()) as { link?: { webUrl?: string } };
    if (!payload.link?.webUrl) {
      throw new Error("OneDrive share link response had no webUrl");
    }
    return payload.link.webUrl;
  }

  return {
    isConfigured() {
      return configured;
    },

    async lastModifiedAt(itemId) {
      const response = await graphRequest(
        `/drives/${config.driveId}/items/${itemId}?$select=lastModifiedDateTime`
      );
      if (!response.ok) {
        throw new Error(`OneDrive lookup failed (${response.status})`);
      }
      return ((await response.json()) as { lastModifiedDateTime?: string }).lastModifiedDateTime;
    },

    async provisionPresenterTemplate({ event, user }) {
      if (!configured) {
        throw new Error("OneDrive integration is not configured");
      }

      const volumeLabel = eventVolumeLabel(event);
      const folderName = `PechaKucha-${volumeLabel}`;
      const folder = await ensureFolder(config.eventsRootPath!, folderName);
      if (!folder.id) {
        throw new Error(`OneDrive folder '${folderName}' could not be resolved`);
      }

      const existingNames = await listChildNames(folder.id);
      const fileName = presentationFileName({
        volumeLabel,
        displayName: user.displayName,
        existingNames
      });

      const copied = await copyTemplateInto({
        targetFolderId: folder.id,
        fileName
      });

      const shareUrl = await createAnonymousEditLink(copied.id!);

      return {
        fileName,
        folderName,
        itemId: copied.id!,
        shareUrl,
        webUrl: copied.webUrl
      };
    }
  };
}
