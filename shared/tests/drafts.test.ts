import { afterEach, describe, expect, it, vi } from "vitest";
import {
  clearDrafts,
  discardDraft,
  editDraft,
  hasUnstoredDrafts,
  readDraft,
  viewDraft
} from "../src/drafts";

function storage(overrides: object = {}) {
  const rows = new Map<string, string>();
  vi.stubGlobal("localStorage", {
    get length() {
      return rows.size;
    },
    key: (index: number) => [...rows.keys()][index] ?? null,
    getItem: (key: string) => rows.get(key) ?? null,
    setItem: (key: string, value: string) => void rows.set(key, value),
    removeItem: (key: string) => void rows.delete(key),
    ...overrides
  });
  return rows;
}

const saved = { title: "Old", notes: "" };

describe("drafts", () => {
  afterEach(() => {
    vi.useRealTimers();
    clearDrafts("u1");
    clearDrafts("u2");
    vi.unstubAllGlobals();
  });

  it("keeps only what differs, so the rest follows the record", () => {
    storage();
    editDraft("u1:a", saved, { title: "Mine" });

    expect(viewDraft(readDraft("u1:a"), { title: "Old", notes: "theirs" })).toMatchObject({
      values: { title: "Mine", notes: "theirs" },
      conflicts: []
    });

    editDraft("u1:a", saved, { title: "Old" });
    expect(readDraft("u1:a")).toBeUndefined();
  });

  it("says when a typed field has changed elsewhere", () => {
    storage();
    editDraft("u1:a", saved, { title: "Mine" });

    expect(viewDraft(readDraft("u1:a"), { ...saved, title: "Theirs" }).conflicts).toEqual([
      "title"
    ]);
  });

  it("forgets after a week, and ignores what is damaged or no longer fits", () => {
    const rows = storage();
    vi.useFakeTimers();
    editDraft("u1:a", saved, { title: "Mine" });
    vi.advanceTimersByTime(8 * 24 * 60 * 60 * 1000);
    expect(readDraft("u1:a")).toBeUndefined();

    rows.set("pkgo:draft:u1:b", "{not json");
    expect(readDraft("u1:b")).toBeUndefined();

    editDraft<{ title: unknown }>("u1:c", saved, { title: 7 });
    expect(viewDraft(readDraft("u1:c"), saved).dirty).toBe(false);
  });

  it("clears one person's drafts and leaves another's", () => {
    storage();
    editDraft("u1:a", saved, { title: "One" });
    editDraft("u2:a", saved, { title: "Two" });

    clearDrafts("u1");

    expect(readDraft("u1:a")).toBeUndefined();
    expect(readDraft("u2:a")?.changes).toEqual({ title: "Two" });
  });

  it("holds them in memory where storage refuses, and says they would be lost", () => {
    storage({
      setItem: () => {
        throw new Error("full");
      }
    });
    editDraft("u1:a", saved, { title: "Mine" });

    expect(readDraft("u1:a")?.changes).toEqual({ title: "Mine" });
    expect(hasUnstoredDrafts()).toBe(true);

    discardDraft("u1:a");
    expect(hasUnstoredDrafts()).toBe(false);
  });
});
