import { useSyncExternalStore } from "react";
import type { UserRecord } from "./api";
import { logoUrl } from "./logo";

export type Appearance = NonNullable<UserRecord["appearance"]>;
export type Theme = NonNullable<Appearance["theme"]>;
export type Scheme = "light" | "dark";

/** Each accent has a shade for light backgrounds and its partner for dark ones. */
export const accents = [
  { id: "blue", name: "Blue", light: "#2563eb", dark: "#60a5fa" },
  { id: "indigo", name: "Indigo", light: "#4f46e5", dark: "#818cf8" },
  { id: "violet", name: "Violet", light: "#7c3aed", dark: "#a78bfa" },
  { id: "pink", name: "Pink", light: "#db2777", dark: "#f472b6" },
  { id: "red", name: "Red", light: "#dc2626", dark: "#f87171" },
  { id: "orange", name: "Orange", light: "#c2410c", dark: "#fb923c" },
  { id: "green", name: "Green", light: "#15803d", dark: "#4ade80" },
  { id: "teal", name: "Teal", light: "#0f766e", dark: "#2dd4bf" }
] as const;

/** Someone who hasn't chosen gets a color from their ID, so that people differ from the start. */
export function defaultAccent(userId: string) {
  const hash = [...userId].reduce((sum, letter) => (sum * 31 + letter.charCodeAt(0)) >>> 0, 0);
  return accents[hash % accents.length]!.id;
}

export function accentFor(user: { userId: string; appearance?: Appearance }) {
  const id = user.appearance?.accentColor ?? defaultAccent(user.userId);
  return accents.find((entry) => entry.id === id) ?? accents[0];
}

// The last choice is kept in the browser so it applies before the account has loaded.
const STORAGE_KEY = "pkn.appearance";
const listeners = new Set<() => void>();
let current: Appearance = {};

function systemQuery(): MediaQueryList | undefined {
  return window.matchMedia?.("(prefers-color-scheme: dark)");
}

export function currentScheme(): Scheme {
  const theme = current.theme ?? "system";
  if (theme !== "system") {
    return theme;
  }
  return systemQuery()?.matches ? "dark" : "light";
}

function apply() {
  const scheme = currentScheme();
  const accent = accents.find((entry) => entry.id === current.accentColor) ?? accents[0];
  const root = document.documentElement;
  root.classList.toggle("dark", scheme === "dark");
  root.style.setProperty("--color-accent", accent[scheme]);
  const letters = scheme === "dark" ? "#09090b" : "#fff";
  document
    .querySelector<HTMLLinkElement>('link[rel="icon"]')
    ?.setAttribute("href", logoUrl(accent[scheme], letters));
  listeners.forEach((listener) => listener());
}

export function saveAppearance(appearance: Appearance | undefined) {
  current = appearance ?? {};
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(current));
  } catch {
    // It will be applied again once the account loads.
  }
  apply();
}

/** Call once, before the first render. */
export function initAppearance() {
  try {
    current = JSON.parse(window.localStorage.getItem(STORAGE_KEY) ?? "{}") as Appearance;
  } catch {
    current = {};
  }
  systemQuery()?.addEventListener("change", apply);
  apply();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}

/** The scheme on screen right now, whether chosen or following the system. */
export function useScheme(): Scheme {
  return useSyncExternalStore(subscribe, currentScheme);
}
