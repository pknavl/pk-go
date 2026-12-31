import { useOutletContext } from "react-router";
import type { PublicSitePayload } from "./lib/api";

export const useSite = () => useOutletContext<PublicSitePayload>();
