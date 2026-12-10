export type DropPosition = "before" | "after";

/**
 * Moves the entry `id` next to `targetId`; every other entry keeps its
 * relative order. Returns the list unchanged when either id is missing.
 */
export function moveRelative<T>(
  list: T[],
  idOf: (entry: T) => string,
  id: string,
  targetId: string,
  position: DropPosition,
): T[] {
  const moved = list.find((entry) => idOf(entry) === id);
  if (!moved || id === targetId) return list;
  const rest = list.filter((entry) => entry !== moved);
  const targetIndex = rest.findIndex((entry) => idOf(entry) === targetId);
  if (targetIndex < 0) return list;
  const index = position === "before" ? targetIndex : targetIndex + 1;
  return [...rest.slice(0, index), moved, ...rest.slice(index)];
}
