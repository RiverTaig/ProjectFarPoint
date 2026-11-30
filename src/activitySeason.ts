export type ActivitySeason = 'winter' | 'spring' | 'summer' | 'fall';

// Match pfp_activity_season in SQL, including the existing UTC date cutoffs.
export function getActivitySeason(startedAt: string | null, latitude: number | null | undefined): ActivitySeason | null {
  if (!startedAt || typeof latitude !== 'number' || !Number.isFinite(latitude) || Math.abs(latitude) > 90) return null;
  const date = new Date(startedAt);
  if (Number.isNaN(date.getTime())) return null;
  const monthDay = (date.getUTCMonth() + 1) * 100 + date.getUTCDate();
  const north: ActivitySeason = monthDay >= 322 && monthDay <= 620 ? 'spring'
    : monthDay >= 621 && monthDay <= 921 ? 'summer'
    : monthDay >= 922 && monthDay <= 1220 ? 'fall' : 'winter';
  if (latitude >= 0) return north;
  return { winter: 'summer', spring: 'fall', summer: 'winter', fall: 'spring' }[north] as ActivitySeason;
}
