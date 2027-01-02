import { ReactNode, useEffect, useId, useState } from "react";
import { createPortal } from "react-dom";

/** A button that says more on hover or focus, and on tap unless it does something else. */
export function Tip({
  label,
  content,
  className,
  onClick,
  children
}: {
  label: string;
  content: ReactNode;
  className?: string;
  /** What pressing does, in place of showing the words. */
  onClick?: () => void;
  children: ReactNode;
}) {
  const id = useId();
  const [at, setAt] = useState<{ top: number; left: number } | null>(null);
  const show = (element: HTMLElement) => {
    const { bottom, left } = element.getBoundingClientRect();
    setAt({ top: bottom + 6, left: Math.max(8, Math.min(left, window.innerWidth - 272)) });
  };
  const hide = () => setAt(null);
  const open = at !== null;

  // Touch browsers don't all focus a tapped button, so there may be no blur to close it.
  useEffect(() => {
    if (!open) {
      return;
    }

    const close = (event: Event) => {
      if (event.type !== "keydown" || (event as KeyboardEvent).key === "Escape") {
        setAt(null);
      }
    };
    document.addEventListener("pointerdown", close);
    document.addEventListener("keydown", close);
    window.addEventListener("scroll", close, true);
    return () => {
      document.removeEventListener("pointerdown", close);
      document.removeEventListener("keydown", close);
      window.removeEventListener("scroll", close, true);
    };
  }, [open]);

  return (
    <>
      <button
        type="button"
        aria-label={label}
        aria-describedby={open ? id : undefined}
        className={className}
        onMouseEnter={(event) => show(event.currentTarget)}
        onMouseLeave={hide}
        onFocus={(event) => show(event.currentTarget)}
        onBlur={hide}
        onClick={(event) => {
          if (onClick) {
            hide();
            onClick();
          } else {
            show(event.currentTarget);
          }
        }}
      >
        {children}
      </button>
      {at
        ? // In the body, so that a scrolling table or dialog cannot clip it.
          createPortal(
            <span
              id={id}
              role="tooltip"
              style={at}
              className="pointer-events-none fixed z-100 w-max max-w-64 rounded-lg bg-zinc-900 px-3 py-2 text-left text-xs/5 font-normal whitespace-normal text-white shadow-lg dark:bg-zinc-700"
            >
              {content}
            </span>,
            document.body
          )
        : null}
    </>
  );
}
