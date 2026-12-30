import "@testing-library/jest-dom/vitest";
import { cleanup, configure } from "@testing-library/react";
import { afterEach, vi } from "vitest";

// Pages load on first use, which on a shared CI runner can outlast the default second.
configure({ asyncUtilTimeout: 5000 });

if (typeof URL.createObjectURL !== "function") {
  URL.createObjectURL = vi.fn(() => "blob:mock-object-url");
}
if (typeof URL.revokeObjectURL !== "function") {
  URL.revokeObjectURL = vi.fn();
}

// jsdom cannot navigate to blob: URLs, which programmatic download-anchor
// clicks trigger; fireEvent-based clicks are unaffected by this stub.
HTMLAnchorElement.prototype.click = vi.fn();

afterEach(() => {
  cleanup();
});

// Headless UI measures elements when it opens menus and dialogs; jsdom cannot.
globalThis.ResizeObserver ??= class {
  observe() {}
  unobserve() {}
  disconnect() {}
};
window.scrollTo = vi.fn();
