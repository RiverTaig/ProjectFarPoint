export const activityTypes = ['Walk', 'Hike', 'Run', 'Kayak', 'Raft', 'Ski', 'Snowshoe'] as const;
export type ActivityType = typeof activityTypes[number];
export function earnsDirectCredit(type: string) {
  return ['Walk', 'Hike', 'Run', 'Snowshoe'].includes(type);
}
export function importActivityType(value: unknown): ActivityType {
  if (value === undefined) return 'Walk';
  if (!activityTypes.includes(value as ActivityType)) throw new Error('Choose a supported activity type.');
  return value as ActivityType;
}
