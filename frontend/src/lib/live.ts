/*
 * One WebSocket per tab, on which the server says what has changed. It carries no records: what
 * is on screen fetches again through the API. See docs/realtime.md.
 */
import { rememberNames } from "./recentWrites";

export interface LiveChange {
  /** Absent after a reconnection, when anything may have been missed. */
  kinds?: Set<string>;
}

/** API Gateway closes a connection idle for ten minutes. */
const PING_MS = 5 * 60 * 1000;
const PONG_MS = 10 * 1000;
const RETRY_MS = 1000;
const MAX_RETRY_MS = 60 * 1000;
/** Signals arriving together make one fetch, and never wait longer than the second. */
const SETTLE_MS = 300;
const MAX_WAIT_MS = 2000;

const listeners = new Set<(change: LiveChange) => void>();

export function onLiveChange(listener: (change: LiveChange) => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** Connects until the returned function is called. Does nothing without an address. */
export function connectLive(url: string, token: () => Promise<string | undefined>): () => void {
  if (!url || typeof WebSocket === "undefined") {
    return () => {};
  }

  let socket: WebSocket | undefined;
  let stopped = false;
  let failures = 0;
  /** Set once something could have been missed. */
  let missed = false;
  let retry: ReturnType<typeof setTimeout> | undefined;
  let ping: ReturnType<typeof setInterval> | undefined;
  let pong: ReturnType<typeof setTimeout> | undefined;
  let settle: ReturnType<typeof setTimeout> | undefined;
  let waitingSince = 0;
  let pending: Set<string> | "all" | undefined;

  function flush() {
    const kinds = pending === "all" ? undefined : pending;
    pending = undefined;
    listeners.forEach((listener) => listener({ kinds }));
  }

  function tell(kinds: string[] | "all") {
    if (!pending) {
      waitingSince = Date.now();
    }
    pending =
      kinds === "all" || pending === "all" ? "all" : new Set([...(pending ?? []), ...kinds]);
    clearTimeout(settle);
    settle = setTimeout(
      flush,
      Math.max(0, Math.min(SETTLE_MS, waitingSince + MAX_WAIT_MS - Date.now()))
    );
  }

  function lost() {
    clearInterval(ping);
    clearTimeout(pong);
    socket = undefined;
    missed = true;
    if (!stopped) {
      const wait = Math.min(RETRY_MS * 2 ** failures, MAX_RETRY_MS);
      failures += 1;
      // Spread out, so that tabs do not all return at once.
      retry = setTimeout(() => void open(), wait / 2 + Math.random() * (wait / 2));
    }
  }

  function drop() {
    const current = socket;
    if (current) {
      current.onclose = null;
      current.onmessage = null;
      current.close();
      lost();
    }
  }

  /** A connection that slept through a network change looks open until it is tried. */
  function check() {
    if (socket?.readyState !== WebSocket.OPEN) {
      return;
    }
    clearTimeout(pong);
    socket.send(JSON.stringify({ action: "ping" }));
    pong = setTimeout(drop, PONG_MS);
  }

  async function open() {
    const current = await token().catch(() => undefined);
    if (stopped || socket) {
      return;
    }
    if (!current) {
      lost();
      return;
    }

    let next: WebSocket;
    try {
      next = new WebSocket(`${url}?token=${encodeURIComponent(current)}`);
    } catch {
      lost();
      return;
    }
    socket = next;
    next.onopen = () => {
      failures = 0;
      ping = setInterval(check, PING_MS);
      if (missed) {
        missed = false;
        tell("all");
      }
    };
    next.onmessage = ({ data }) => {
      clearTimeout(pong);
      try {
        const message = JSON.parse(String(data)) as {
          type?: string;
          kinds?: string[];
          keys?: string[];
        };
        if (message.type === "changed" && message.kinds) {
          // Sent back with the fetches, so that they are read past an index that lags.
          rememberNames(message.keys ?? []);
          tell(message.kinds);
        }
      } catch {
        // Not something this version understands.
      }
    };
    next.onclose = lost;
  }

  /** Back online, or the tab is looked at again: no waiting out the delay. */
  function wake() {
    if (document.visibilityState === "hidden") {
      return;
    }
    if (socket) {
      check();
    } else {
      clearTimeout(retry);
      failures = 0;
      void open();
    }
  }

  window.addEventListener("online", wake);
  document.addEventListener("visibilitychange", wake);
  void open();

  return () => {
    stopped = true;
    window.removeEventListener("online", wake);
    document.removeEventListener("visibilitychange", wake);
    clearTimeout(retry);
    clearTimeout(settle);
    drop();
  };
}
