const RELOAD_KEY = "pkgo:preload-reload";
const RELOAD_INTERVAL = 60_000;

/** Recover from stale lazy-loaded bundles after a deployment, at most once per minute per tab. */
export function installPreloadRecovery(reload = () => window.location.reload()) {
  const onPreloadError = (event: Event) => {
    try {
      const previous = window.sessionStorage.getItem(RELOAD_KEY);
      const now = Date.now();
      if (previous !== null && now - Number(previous) < RELOAD_INTERVAL) {
        return;
      }
      window.sessionStorage.setItem(RELOAD_KEY, String(now));
    } catch {
      // Without a persistent guard, reloading could loop indefinitely. Let the error surface.
      return;
    }

    event.preventDefault();
    reload();
  };

  window.addEventListener("vite:preloadError", onPreloadError);
  return () => window.removeEventListener("vite:preloadError", onPreloadError);
}
