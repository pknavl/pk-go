import type { PresenterOnEventRecord } from "./api";

export function rosterOrder(presenters: PresenterOnEventRecord[]): PresenterOnEventRecord[] {
  return [...presenters].sort(
    (left, right) =>
      (left.orderIndex ?? "999").localeCompare(right.orderIndex ?? "999") ||
      left.userId.localeCompare(right.userId)
  );
}

/** A presenter who has not been grouped with anyone has a presentation to themselves. */
export function presentationIdOf(presenter: { userId: string; presentationId?: string }): string {
  return presenter.presentationId ?? `presentation_${presenter.userId}`;
}

/** Presenters giving one talk, together, placed where the first of them comes. */
export function byPresentation<T extends { userId: string; presentationId?: string }>(
  presenters: T[]
): T[][] {
  const groups = new Map<string, T[]>();
  for (const presenter of presenters) {
    const id = presentationIdOf(presenter);
    groups.set(id, [...(groups.get(id) ?? []), presenter]);
  }
  return [...groups.values()];
}
