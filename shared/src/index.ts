export type Role = "admin" | "organizer" | "presenter" | "emcee" | "volunteer";

export interface WsOutboundMessage {
  type: string;
  payload: unknown;
}

export interface ApiHealthResponse {
  ok: true;
  service: "api";
  message: string;
}
