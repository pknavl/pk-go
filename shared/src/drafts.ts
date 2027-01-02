/*
 * What someone has typed and not saved, so that it outlasts a refresh, leaving the page and new
 * data arriving. Only the fields that differ from what is saved are kept, so that the rest follow
 * the record. Passwords, one-time codes and file contents must never be given to this.
 */
const PREFIX = "pkgo:draft:";
const DAY_MS = 24 * 60 * 60 * 1000;
let keptForMs = 7 * DAY_MS;

/** How long after the last typing a draft is still offered. A week unless said otherwise. */
export function keepDraftsFor(days: number): void {
  keptForMs = days * DAY_MS;
}

interface Store {
  readonly length: number;
  key(index: number): string | null;
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export interface Draft {
  /** When it was last typed into. */
  at: number;
  changes: Record<string, unknown>;
  /** What each changed field held when it was first typed into. */
  base: Record<string, unknown>;
}

/** Where storage is unavailable or full: kept until the page is closed. */
const memory = new Map<string, string>();
const listeners = new Set<() => void>();

// `localStorage` can throw on being read, as where cookies are blocked.
function storage(): Store | undefined {
  try {
    return (globalThis as unknown as { localStorage?: Store }).localStorage;
  } catch {
    return undefined;
  }
}

/** The draft as stored, which changes only when the draft does. */
export function rawDraft(key: string): string | null {
  const held = memory.get(PREFIX + key);
  if (held !== undefined) {
    return held;
  }
  try {
    return storage()?.getItem(PREFIX + key) ?? null;
  } catch {
    return null;
  }
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

/** Nothing for one that is missing, damaged or too old. */
export function parseDraft(raw: string | null): Draft | undefined {
  try {
    const draft = JSON.parse(raw ?? "null") as Partial<Draft> | null;
    return draft &&
      typeof draft.at === "number" &&
      draft.at > Date.now() - keptForMs &&
      isRecord(draft.changes) &&
      isRecord(draft.base)
      ? (draft as Draft)
      : undefined;
  } catch {
    return undefined;
  }
}

export const readDraft = (key: string) => parseDraft(rawDraft(key));

function write(fullKey: string, value: string | undefined) {
  memory.delete(fullKey);
  try {
    if (value === undefined) {
      storage()?.removeItem(fullKey);
    } else {
      const store = storage();
      if (!store) {
        throw new Error("No storage");
      }
      store.setItem(fullKey, value);
    }
  } catch {
    if (value !== undefined) {
      memory.set(fullKey, value);
    }
  }
}

function changed() {
  listeners.forEach((listener) => listener());
}

export function writeDraft(key: string, draft: Draft | undefined): void {
  const empty = !draft || Object.keys(draft.changes).length === 0;
  write(PREFIX + key, empty ? undefined : JSON.stringify(draft));
  changed();
}

export function subscribeDrafts(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function storedKeys(): string[] {
  const keys = [...memory.keys()];
  try {
    const store = storage();
    for (let index = 0; index < (store?.length ?? 0); index += 1) {
      const key = store!.key(index);
      if (key?.startsWith(PREFIX)) {
        keys.push(key);
      }
    }
  } catch {
    // What is in memory is all there is.
  }
  return keys;
}

/** One person's drafts, for when they sign out. Anyone else's are left for them. */
export function clearDrafts(owner: string): void {
  storedKeys()
    .filter((key) => key.startsWith(`${PREFIX}${owner}:`))
    .forEach((key) => write(key, undefined));
  changed();
}

export function removeExpiredDrafts(): void {
  storedKeys()
    .filter((key) => !readDraft(key.slice(PREFIX.length)))
    .forEach((key) => write(key, undefined));
}

/** Whether closing the page would lose something, because it could not be stored. */
export const hasUnstoredDrafts = () => memory.size > 0;

export const same = (left: unknown, right: unknown) =>
  JSON.stringify(left ?? null) === JSON.stringify(right ?? null);

/** A stored value that no longer suits its field is not used. */
const suits = (value: unknown, saved: unknown) =>
  saved === null ||
  saved === undefined ||
  (typeof value === typeof saved && Array.isArray(value) === Array.isArray(saved));

/** The record with what has been typed over it. */
export function viewDraft<T extends object>(draft: Draft | undefined, saved: T) {
  const held = saved as Record<string, unknown>;
  const changes = Object.fromEntries(
    Object.entries(draft?.changes ?? {}).filter(
      ([field, value]) =>
        Object.hasOwn(held, field) && suits(value, held[field]) && !same(value, held[field])
    )
  ) as Partial<T>;

  return {
    values: { ...saved, ...changes },
    changes,
    dirty: Object.keys(changes).length > 0,
    /** Typed over here, and changed elsewhere since. */
    conflicts: Object.keys(changes).filter(
      (field) => !same(draft!.base[field], held[field])
    ) as (keyof T & string)[]
  };
}

/** Records typing, forgetting anything that is back to what is saved. */
export function editDraft<T extends object>(key: string, saved: T, patch: Partial<T>): void {
  const draft = readDraft(key);
  const changes = { ...draft?.changes };
  const base = { ...draft?.base };
  const held = saved as Record<string, unknown>;

  for (const [field, value] of Object.entries(patch)) {
    if (same(value, held[field])) {
      delete changes[field];
      delete base[field];
    } else {
      changes[field] = value ?? null;
      if (!Object.hasOwn(base, field)) {
        base[field] = held[field] ?? null;
      }
    }
  }

  writeDraft(key, { at: Date.now(), changes, base });
}

/** Forgets some fields, or with none named, the whole draft. */
export function discardDraft(key: string, fields?: string[]): void {
  const draft = readDraft(key);
  if (!draft || !fields) {
    writeDraft(key, undefined);
    return;
  }

  const drop = (held: Record<string, unknown>) =>
    Object.fromEntries(Object.entries(held).filter(([field]) => !fields.includes(field)));
  writeDraft(key, { at: draft.at, changes: drop(draft.changes), base: drop(draft.base) });
}
