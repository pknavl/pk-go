export interface FrontendConfig {
  appApiUrl: string;
  appWsUrl: string;
  userPoolId: string;
  appClientId: string;
  region: string;
  /** The public website, or "" where it isn't known. */
  websiteUrl: string;
}

/** The app is at app.<domain>, beside the website at <domain>, or dev.<domain> for dev's app. */
export function websiteFor(hostname: string): string {
  const match = /^app(-dev)?\.(.+)$/.exec(hostname);
  return match ? `https://${match[1] ? "dev." : ""}${match[2]}` : "";
}

export function getConfig(): FrontendConfig {
  return {
    appApiUrl: import.meta.env.VITE_APP_API_URL ?? "",
    appWsUrl: import.meta.env.VITE_APP_WS_URL ?? "",
    userPoolId: import.meta.env.VITE_COGNITO_USER_POOL_ID ?? "",
    appClientId: import.meta.env.VITE_COGNITO_APP_CLIENT_ID ?? "",
    region: import.meta.env.VITE_AWS_REGION ?? "us-east-2",
    websiteUrl: import.meta.env.VITE_WEBSITE_URL || websiteFor(window.location.hostname)
  };
}
