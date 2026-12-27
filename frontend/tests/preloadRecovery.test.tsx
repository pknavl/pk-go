import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { installPreloadRecovery } from "../src/lib/preloadRecovery";

describe("preload recovery", () => {
  const reload = vi.fn();
  let uninstall: () => void;

  const preloadError = () => {
    const event = new Event("vite:preloadError", { cancelable: true });
    window.dispatchEvent(event);
    return event;
  };

  beforeEach(() => {
    window.sessionStorage.clear();
    reload.mockReset();
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-01-01T00:00:00Z"));
    uninstall = installPreloadRecovery(reload);
  });

  afterEach(() => {
    uninstall();
    vi.restoreAllMocks();
    vi.useRealTimers();
    window.sessionStorage.clear();
  });

  it("reloads on a failed preload, but lets repeated failures surface", () => {
    expect(preloadError().defaultPrevented).toBe(true);
    expect(reload).toHaveBeenCalledTimes(1);

    // A new document in the same tab still has the guard in session storage.
    uninstall();
    uninstall = installPreloadRecovery(reload);
    expect(preloadError().defaultPrevented).toBe(false);
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it("allows recovery again after the retry interval", () => {
    preloadError();
    vi.advanceTimersByTime(60_000);

    expect(preloadError().defaultPrevented).toBe(true);
    expect(reload).toHaveBeenCalledTimes(2);
  });

  it("does not reload without a persistent loop guard", () => {
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("Storage unavailable");
    });

    expect(preloadError().defaultPrevented).toBe(false);
    expect(reload).not.toHaveBeenCalled();
  });

  it("does not reload for unrelated errors", () => {
    window.dispatchEvent(new Event("error", { cancelable: true }));
    expect(reload).not.toHaveBeenCalled();
  });
});
