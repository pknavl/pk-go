export interface PublicEventSummary {
  slug: string;
  name: string;
  isVolume: boolean;
  volumeNumber?: number;
  date: string;
  venueName: string;
  doorsTime?: string;
  eventStartTime?: string;
  eventEndTime?: string;
  publicDescription?: string;
  posterImageUrl?: string;
  ticketUrl?: string;
  status: string;
}

export interface PublicPresenter {
  displayName: string;
  pronouns?: string;
  bio?: string;
  headshotUrl?: string;
  socialLinks?: {
    instagram?: string;
    bluesky?: string;
    linkedin?: string;
    website?: string;
  };
  orderIndex?: string;
}

export interface PublicEventDetail extends PublicEventSummary {
  presenters: PublicPresenter[];
}

export interface PublicSponsor {
  name: string;
  tier?: string;
  url?: string;
  logoUrl?: string;
  blurb?: string;
}

export interface PublicSitePage {
  pageId: string;
  title: string;
  bodyHtml: string;
  heroImageUrl?: string;
}

export interface PublicSitePayload {
  upcomingEvents: PublicEventSummary[];
  pastEvents: PublicEventSummary[];
  sponsors: PublicSponsor[];
  pages: PublicSitePage[];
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

export function fetchSite(): Promise<PublicSitePayload> {
  return getJson<PublicSitePayload>("/public/site");
}

export async function fetchEvent(slug: string): Promise<PublicEventDetail> {
  const payload = await getJson<{ event: PublicEventDetail }>(
    `/public/events/${encodeURIComponent(slug)}`
  );
  return payload.event;
}
