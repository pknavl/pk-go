import { useEffect } from "react";

const SITE = "PechaKucha Night Asheville";

export function useTitle(title?: string) {
  useEffect(() => {
    document.title = title ? `${title} · ${SITE}` : SITE;
  }, [title]);
}
