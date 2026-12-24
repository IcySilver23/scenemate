/** Returns shared watchlist IDs with priority saves first, preserving the order of each group. */
export function priorityFirst(sharedIds: string[], priorityIds: string[] | undefined): string[] {
  const shared = new Set(sharedIds);
  const priority = (priorityIds ?? []).filter((id) => shared.has(id));
  const prioritySet = new Set(priority);
  return [...priority, ...sharedIds.filter((id) => !prioritySet.has(id))];
}
