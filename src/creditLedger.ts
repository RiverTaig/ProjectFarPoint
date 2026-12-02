export const equatorKilometers = 40075.017;
export const extraCreditColor = [246, 183, 80, 1];
export type CreditEntry = {
  automatic?: boolean;
  id: string; kind: 'treadmill' | 'repeat' | 'opening' | 'transfer';
  kilometers: number | string; occurred_on: string; description: string;
  destination: 'Voyager' | 'Far Point Trail' | null;
};
export function creditSummary(entries: CreditEntry[]) {
  // Store and total whole meters to avoid decimal rounding errors at spending limits.
  let earnedMeters = 0, transferredMeters = 0;
  const destinationMeters = { Voyager: 0, 'Far Point Trail': 0 };
  for (const entry of entries) {
    const km = Number(entry.kilometers);
    if (!Number.isFinite(km) || km <= 0) continue;
    const meters = Math.round(km * 1000);
    if (entry.kind === 'transfer' && entry.destination) {
      transferredMeters += meters;
      destinationMeters[entry.destination] += meters;
    } else if (entry.kind !== 'transfer') earnedMeters += meters;
  }
  return {
    earned: earnedMeters / 1000,
    transferred: transferredMeters / 1000,
    available: Math.max(0, earnedMeters - transferredMeters) / 1000,
    destinations: {
      Voyager: destinationMeters.Voyager / 1000,
      'Far Point Trail': destinationMeters['Far Point Trail'] / 1000,
    },
  };
}
// Eastward from the Greenwich meridian. Split at the date line for ArcGIS.
export function equatorPaths(startKm: number, endKm: number): number[][][] {
  const start = Math.max(0, Math.min(equatorKilometers, startKm)) / equatorKilometers * 360;
  const end = Math.max(0, Math.min(equatorKilometers, endKm)) / equatorKilometers * 360;
  if (end <= start) return [];
  const paths: number[][][] = [[]];
  const steps = Math.max(1, Math.ceil(end - start));
  for (let i = 0; i <= steps; i++) {
    const degrees = start + (end - start) * i / steps;
    const path = paths[paths.length - 1];
    if (path.length && degrees > 180 && path[path.length - 1][0] >= 0) {
      path.push([180, 0]); paths.push([[-180, 0]]);
    }
    paths[paths.length - 1].push([degrees > 180 ? degrees - 360 : degrees, 0]);
  }
  return paths;
}
