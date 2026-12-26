import { useCallback, useEffect, useRef, useState } from "react";
import { errorMessage } from "../lib/format";

export interface Resource<T> {
  data: T | undefined;
  error: string;
  loading: boolean;
  /** Fetches again, keeping the current data on screen until the new data arrives. */
  reload: () => Promise<void>;
}

/** Loads data when the component mounts and again whenever `key` changes. */
export function useResource<T>(load: () => Promise<T>, key = ""): Resource<T> {
  const [state, setState] = useState<{ key: string; data?: T; error: string; loading: boolean }>({
    key,
    error: "",
    loading: true
  });
  const loadRef = useRef(load);
  loadRef.current = load;
  const keyRef = useRef(key);
  keyRef.current = key;
  const latest = useRef(0);

  const reload = useCallback(async () => {
    const request = ++latest.current;
    const requestedKey = keyRef.current;
    try {
      const data = await loadRef.current();
      if (request === latest.current) {
        setState({ key: requestedKey, data, error: "", loading: false });
      }
    } catch (error) {
      if (request === latest.current) {
        setState((current) => ({
          key: requestedKey,
          data: current.key === requestedKey ? current.data : undefined,
          error: errorMessage(error),
          loading: false
        }));
      }
    }
  }, []);

  useEffect(() => {
    void reload();
  }, [key, reload]);

  // Never hand out data that was loaded for a previous key.
  const stale = state.key !== key;
  return {
    data: stale ? undefined : state.data,
    error: stale ? "" : state.error,
    loading: stale || state.loading,
    reload
  };
}
