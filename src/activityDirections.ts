export type ScreenPoint = { x: number; y: number };
export type DirectionArrow = ScreenPoint & { angle: number; bidirectional: boolean };
type Segment = { a: ScreenPoint; b: ScreenPoint; dx: number; dy: number; length: number };

// Work in screen pixels so arrows stay small and evenly spaced at every zoom.
// Reverse travel is detected within this activity, never between activities.
export function activityDirectionArrows(
  paths: ScreenPoint[][], width: number, height: number, reverseTolerance = 4,
): DirectionArrow[] {
  const segments: Segment[] = [];
  const groups: Segment[][] = [];
  for (const path of paths) {
    const group: Segment[] = [];
    for (let i = 1; i < path.length; i++) {
      const a = path[i - 1], b = path[i];
      if (![a.x, a.y, b.x, b.y].every(Number.isFinite)) continue;
      const dx = b.x - a.x, dy = b.y - a.y;
      const length = Math.hypot(dx, dy);
      if (length < 0.01) continue;
      // Clip to the viewport before sampling or indexing very long lines.
      let low = 0, high = 1;
      for (const [p, q] of [[-dx, a.x], [dx, width - a.x], [-dy, a.y], [dy, height - a.y]]) {
        if (p === 0) { if (q < 0) high = -1; }
        else if (p < 0) low = Math.max(low, q / p);
        else high = Math.min(high, q / p);
      }
      if (low >= high) continue;
      const s = {
        a: { x: a.x + dx * low, y: a.y + dy * low },
        b: { x: a.x + dx * high, y: a.y + dy * high },
        dx: dx / length, dy: dy / length, length: length * (high - low),
      };
      segments.push(s); group.push(s);
    }
    groups.push(group);
  }

  const cells = new Map<string, Set<Segment>>();
  const key = (x: number, y: number) => `${Math.floor(x / 16)},${Math.floor(y / 16)}`;
  for (const s of segments) {
    const steps = Math.ceil(s.length / 8);
    for (let i = 0; i <= steps; i++) {
      const k = key(s.a.x + s.dx * s.length * i / steps, s.a.y + s.dy * s.length * i / steps);
      if (!cells.has(k)) cells.set(k, new Set());
      cells.get(k)!.add(s);
    }
  }

  const arrows: DirectionArrow[] = [];
  for (const group of groups) {
    const total = group.reduce((sum, s) => sum + s.length, 0);
    if (total < 24) continue;
    let next = total < 90 ? total / 2 : 45;
    let traveled = 0;
    for (const s of group) {
      while (next <= traveled + s.length) {
        const offset = next - traveled;
        const x = s.a.x + s.dx * offset, y = s.a.y + s.dy * offset;
        next += 90;
        if (x < 8 || x > width - 8 || y < 8 || y > height - 8) continue;
        if (arrows.some(a => Math.hypot(a.x - x, a.y - y) < 55)) continue;
        let bidirectional = false;
        for (const ox of [-16, 0, 16]) for (const oy of [-16, 0, 16]) {
          for (const other of cells.get(key(x + ox, y + oy)) ?? []) {
            if (s.dx * other.dx + s.dy * other.dy > -0.9) continue;
            const along = Math.max(0, Math.min(other.length,
              (x - other.a.x) * other.dx + (y - other.a.y) * other.dy));
            if (Math.hypot(x - other.a.x - along * other.dx, y - other.a.y - along * other.dy) <= reverseTolerance) {
              bidirectional = true;
            }
          }
        }
        arrows.push({ x, y, angle: Math.atan2(s.dy, s.dx) * 180 / Math.PI, bidirectional });
        if (arrows.length >= 150) return arrows;
      }
      traveled += s.length;
    }
  }
  return arrows;
}
