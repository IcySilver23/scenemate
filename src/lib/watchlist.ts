/** Returns shared watchlist IDs with priority saves first, preserving the order of each group. */
export function priorityFirst(sharedIds: string[], priorityIds: string[] | undefined): string[] {
  const shared = new Set(sharedIds);
  const priority = (priorityIds ?? []).filter((id) => shared.has(id));
  const prioritySet = new Set(priority);
  return [...priority, ...sharedIds.filter((id) => !prioritySet.has(id))];
}

/** Stable sort that always keeps priority titles first, in priority order. */
export function sortPriorityFirst<T>(ids: T[], priorityIds: string[] | undefined, getId: (item: T) => string): T[] {
  const order = new Map((priorityIds ?? []).map((id, index) => [id, index]));
  return ids
    .map((item, index) => ({ item, index, priority: order.get(getId(item)) }))
    .sort((a, b) => {
      if (a.priority !== undefined && b.priority !== undefined) return a.priority - b.priority || a.index - b.index;
      if (a.priority !== undefined) return -1;
      if (b.priority !== undefined) return 1;
      return a.index - b.index;
    })
    .map(({ item }) => item);
}
