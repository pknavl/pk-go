import { useEffect, useRef } from "react";
import { useNavigate } from "react-router";
import type { NavItem } from "./nav";

/** "?" for help and "g then <key>" to change page. */
export function useShortcuts(items: NavItem[], openHelp: () => void) {
  const navigate = useNavigate();
  const chord = useRef(false);
  const latest = useRef({ items, openHelp });
  latest.current = { items, openHelp };

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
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
        chord.current = false;
        return;
      }

      if (event.key === "?") {
        event.preventDefault();
        chord.current = false;
        latest.current.openHelp();
        return;
      }

      if (chord.current) {
        chord.current = false;
        const key = event.key.toLowerCase();
        const href =
          key === "m" ? "/profile" : latest.current.items.find((i) => i.shortcut === key)?.href;
        if (href) {
          void navigate(href);
        }
        return;
      }

      chord.current = event.key === "g";
    }

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [navigate]);
}
