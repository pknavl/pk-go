import { useCallback, useEffect, useRef, useState } from "react";
import { whenNotDragging } from "../lib/dragging";
import { errorMessage } from "../lib/format";
import { onLiveChange } from "../lib/live";

export interface Resource<T> {
  data: T | undefined;
  error: string;
  loading: boolean;
  /** Fetches again, keeping the current data on screen until the new data arrives. */
  reload: () => Promise<void>;
}

/**
 * Loads data when the component mounts and again whenever `key` changes. With `live`, it is also
 * fetched again, quietly, when the server says one of those kinds of thing has changed.
 */
export function useResource<T>(
  load: () => Promise<T>,
  key = "",
  { live }: { live?: string[] } = {}
): Resource<T> {
  const [state, setState] = useState<{ key: string; data?: T; error: string; loading: boolean }>({
    key,
    error: "",
    loading: true
  });
  const loadRef = useRef(load);
  loadRef.current = load;
  const keyRef = useRef(key);
  keyRef.current = key;
  const liveRef = useRef(live);
  liveRef.current = live;
  const latest = useRef(0);
  const newest = useRef<Promise<void>>(Promise.resolve());

  const fetchNow = useCallback((quiet: boolean) => {
    const request = ++latest.current;
    const requestedKey = keyRef.current;
    const done = (async () => {
      try {
        const data = await loadRef.current();
        if (quiet) {
          await whenNotDragging();
        }
        if (request === latest.current) {
          setState({ key: requestedKey, data, error: "", loading: false });
          return;
        }
      } catch (error) {
        if (request === latest.current) {
          setState((current) => {
            const held = current.key === requestedKey ? current.data : undefined;
            // A refresh nobody asked for leaves what is there if it fails.
            return quiet && held !== undefined
              ? current
              : { key: requestedKey, data: held, error: errorMessage(error), loading: false };
          });
          return;
        }
      }
      // Overtaken: whoever is waiting wants the newer answer on screen.
      await newest.current;
    })();
    newest.current = done;
    return done;
  }, []);

  const reload = useCallback(() => fetchNow(false), [fetchNow]);

  useEffect(() => {
    void reload();
  }, [key, reload]);

  useEffect(
    () =>
      onLiveChange(({ kinds }) => {
        const watched = liveRef.current;
        if (watched && (!kinds || watched.some((kind) => kinds.has(kind)))) {
          void fetchNow(true);
        }
      }),
    [fetchNow]
  );

  // Never hand out data that was loaded for a previous key.
  const stale = state.key !== key;
  return {
    data: stale ? undefined : state.data,
    error: stale ? "" : state.error,
    loading: stale || state.loading,
    reload
  };
}
