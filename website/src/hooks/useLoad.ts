import { useEffect, useState } from "react";

/** Loads once per key, ignoring an answer that arrives after the key has changed. */
export function useLoad<T>(load: () => Promise<T>, key: string) {
  const [state, setState] = useState<{ key: string; data?: T; failed?: boolean }>({ key });

  useEffect(() => {
    let cancelled = false;
    load().then(
      (data) => !cancelled && setState({ key, data }),
      () => !cancelled && setState({ key, failed: true })
    );
    return () => {
      cancelled = true;
    };
    // The key stands for everything `load` reads.
  }, [key]);

  return state.key === key ? state : { key };
}
