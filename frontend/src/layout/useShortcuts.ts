import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router";
import type { NavItem } from "./nav";
import type { NavEvent } from "./navEvents";

/** "go" after "g"; "events" after "g then e", while an event can be picked. */
export type Chord = "go" | "events" | null;

/**
 * "?" for help and "g then <key>" to change page. For events there is one key more: "e" or
 * Enter for the list, or the number of an event.
 * Returns how far through such a sequence the keys are, while hints should show.
 */
export function useShortcuts(items: NavItem[], openHelp: () => void, events: NavEvent[]) {
  const navigate = useNavigate();
  const chord = useRef<Chord>(null);
  const [pending, setPending] = useState<Chord>(null);
  const latest = useRef({ items, openHelp, events });
  latest.current = { items, openHelp, events };

  useEffect(() => {
    // The ref is read by the next key press, which can arrive before a re-render.
    function setChord(value: Chord) {
      chord.current = value;
      setPending(value);
    }

    function onKeyDown(event: KeyboardEvent) {
      // Holding a key down is still the same press.
      if (event.repeat) {
        return;
      }

      const target = event.target as HTMLElement | null;
      const typing =
        target?.isContentEditable ||
        ["INPUT", "TEXTAREA", "SELECT"].includes(target?.tagName ?? "");

      if (
        typing ||
        event.ctrlKey ||
        event.metaKey ||
        event.altKey ||
        document.querySelector('[role="dialog"]')
      ) {
        setChord(null);
        return;
      }

      if (event.key === "?") {
        event.preventDefault();
        setChord(null);
        latest.current.openHelp();
        return;
      }

      const stage = chord.current;
      const key = event.key.toLowerCase();

      if (stage === "events") {
        setChord(null);
        const href =
          key === "e" || key === "enter"
            ? "/events"
            : latest.current.events.find((entry) => entry.shortcut === key)?.href;
        if (href) {
          // Enter would otherwise also press whatever has the focus.
          event.preventDefault();
          void navigate(href);
        }
        return;
      }

      if (stage === "go") {
        const href = latest.current.items.find((i) => i.shortcut === key)?.href;
        // Events waits for one more key, to say which.
        setChord(href === "/events" ? "events" : null);
        if (href && href !== "/events") {
          void navigate(href);
        }
        return;
      }

      setChord(event.key === "g" ? "go" : null);
    }

    const cancelChord = () => setChord(null);

    window.addEventListener("keydown", onKeyDown);
    // Captured so that a control which stops the event still dismisses the hints.
    window.addEventListener("pointerdown", cancelChord, true);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("pointerdown", cancelChord, true);
    };
  }, [navigate]);

  return pending;
}
