import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router";
import { NavItem, profileShortcut } from "./nav";

/**
 * "?" for help and "g then <key>" to change page.
 * Returns true between "g" and the next key press or click, while hints should show.
 */
export function useShortcuts(items: NavItem[], openHelp: () => void) {
  const navigate = useNavigate();
  const chord = useRef(false);
  const [pending, setPending] = useState(false);
  const latest = useRef({ items, openHelp });
  latest.current = { items, openHelp };

  useEffect(() => {
    // The ref is read by the next key press, which can arrive before a re-render.
    function setChord(value: boolean) {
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
        setChord(false);
        return;
      }

      if (event.key === "?") {
        event.preventDefault();
        setChord(false);
        latest.current.openHelp();
        return;
      }

      if (chord.current) {
        setChord(false);
        const key = event.key.toLowerCase();
        const href =
          key === profileShortcut
            ? "/profile"
            : latest.current.items.find((i) => i.shortcut === key)?.href;
        if (href) {
          void navigate(href);
        }
        return;
      }

      setChord(event.key === "g");
    }

    const cancelChord = () => setChord(false);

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
