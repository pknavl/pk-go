export interface PublicEventSummary {
  slug: string;
  name: string;
  isVolume: boolean;
  volumeNumber?: number;
  date: string;
  venueName: string;
  venueAddress?: string;
  venueWebsiteUrl?: string;
  foodTruckInfo?: string;
  accessibilityNotes?: string;
  doorsTime?: string;
  eventStartTime?: string;
  eventEndTime?: string;
  publicDescription?: string;
  posterImageUrl?: string;
  posterPortraitUrl?: string;
  ticketUrl?: string;
  status: string;
  collaborators?: string[];
  /** Past nights only. */
  talks?: PublicTalk[];
}

export interface PublicTalk {
  presenters: string[];
  title?: string;
}

export interface PublicPresenter {
  displayName: string;
  videoId?: string;
  bio?: string;
  headshotUrl?: string;
  orderIndex?: string;
}

export interface PublicEventDetail extends PublicEventSummary {
  presenters: PublicPresenter[];
}

export interface PublicOrganizer {
  displayName: string;
  bio?: string;
  photoUrl?: string;
}

export interface PublicSitePayload {
  upcomingEvents: PublicEventSummary[];
  pastEvents: PublicEventSummary[];
  organizers: PublicOrganizer[];
}

export function getPublicApiUrl(): string {
  return import.meta.env.VITE_PUBLIC_API_URL ?? "";
}

export function getSubscribeUrl(): string {
  return (
    import.meta.env.VITE_SUBSCRIBE_URL ??
    "https://us9.list-manage.com/subscribe?u=de7af0754ad555dd20005d9ce&id=d315407227"
  );
}

async function getJson<T>(path: string): Promise<T> {
  const response = await fetch(`${getPublicApiUrl()}${path}`);
  if (!response.ok) {
    throw new Error(`Request failed (${response.status})`);
  }
  return (await response.json()) as T;
}

export async function fetchSite(): Promise<PublicSitePayload> {
  const site = await getJson<PublicSitePayload>("/public/site");
  // A backend from before the organizers page sends no list.
  return { ...site, organizers: site.organizers ?? [] };
}

export async function fetchEvent(slug: string): Promise<PublicEventDetail> {
  const payload = await getJson<{ event: PublicEventDetail }>(
    `/public/events/${encodeURIComponent(slug)}`
  );
  return payload.event;
}

export interface ProposalAnswers {
  name: string;
  occupation: string;
  company: string;
  email: string;
  phone: string;
  heardFrom: string;
  heardFromOther: string;
  title: string;
  topic: string;
  takeaway: string;
  imagesDeadline: string;
  rehearsals: string;
  /** Hidden from people; only a bot fills it in. */
  leaveBlank: string;
}

export class ProposalError extends Error {
  /** The form has been shut, rather than this one proposal refused. */
  constructor(
    message: string,
    readonly closed = false
  ) {
    super(message);
  }
}

export async function fetchProposalsOpen(): Promise<boolean> {
  const response = await fetch(`${getPublicApiUrl()}/public/proposals`, { cache: "no-store" });
  if (!response.ok) {
    throw new Error(`Request failed (${response.status})`);
  }
  return ((await response.json()) as { open: boolean }).open;
}

/** Fails with a message fit to show the person who sent it. */
export async function submitProposal(answers: ProposalAnswers): Promise<void> {
  const fallback = "Your proposal couldn't be sent. Please try again.";
  let response: Response;
  try {
    response = await fetch(`${getPublicApiUrl()}/public/proposals`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(answers)
    });
  } catch {
    throw new ProposalError(fallback);
  }

  if (!response.ok) {
    const body = (await response.json().catch(() => null)) as {
      error?: { code?: string; message?: string };
    } | null;
    throw new ProposalError(
      body?.error?.message ?? fallback,
      body?.error?.code === "PROPOSALS_CLOSED"
    );
  }
}
