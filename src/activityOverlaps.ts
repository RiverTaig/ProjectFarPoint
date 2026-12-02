type ActivityAtPoint = { id: string; started_at?: string | null };

// A single activity can appear in more than one hit-test result.
export function uniqueActivitiesAtPoint<T extends ActivityAtPoint>(activities: T[]): T[] {
  const unique = new Map(activities.map(activity => [activity.id, activity]));
  return [...unique.values()].sort((a, b) => {
    const dateA = Date.parse(a.started_at || '') || 0;
    const dateB = Date.parse(b.started_at || '') || 0;
    return dateB - dateA || a.id.localeCompare(b.id);
  });
}

export function cycleActivityIndex(index: number, direction: number, count: number) {
  return count > 0 ? ((index + direction) % count + count) % count : -1;
}
