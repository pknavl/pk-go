export interface PublicEventSummary {
  slug: string;
  name: string;
  isVolume: boolean;
  volumeNumber?: number;
  date: string;
  venueName: string;
  venueAddress?: string;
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
}

export interface PublicPresenter {
  displayName: string;
  presentationTitle?: string;
  bio?: string;
  headshotUrl?: string;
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

export interface PublicOrganizer {
  displayName: string;
  bio?: string;
  photoUrl?: string;
}

export interface PublicSitePayload {
  upcomingEvents: PublicEventSummary[];
  pastEvents: PublicEventSummary[];
  sponsors: PublicSponsor[];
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
