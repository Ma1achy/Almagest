/** What a while of moving came to, from the places noted on the way. */
// source: IAU 2015 B2, 1 pc = 648000/π au, au = 149597870700 m
const M_PER_PC = 648000 / Math.PI * 149597870700;
const CELL_PC = 1e6;

/** Metres between two readings of the same frame; null where the frame changed, since each counts from its own middle. */
export function movedM(a, b) {
  if (!a?.offset || !b?.offset || a.frame !== b.frame) return null;
  const cell = i => ((b.cell?.[i] ?? 0) - (a.cell?.[i] ?? 0)) * CELL_PC;
  return Math.hypot(...a.offset.map((x, i) => (b.offset[i] - x) * a.unitPc + cell(i))) * M_PER_PC;
}

/** The angle the eye turned through, from the two rotation matrices. */
export function turnedDeg(a, b) {
  if (!a?.rows || !b?.rows) return null;
  const trace = a.rows.reduce((sum, x, i) => sum + x * b.rows[i], 0);
  return Math.round(Math.acos(Math.max(-1, Math.min(1, (trace - 1) / 2))) * 18000 / Math.PI) / 100;
}

export function journey(samples) {
  const seen = samples.filter(Boolean), first = seen[0], last = seen.at(-1);
  const route = [], nearest = new Map();
  seen.forEach((s, i) => {
    const label = [s.frame, s.address ?? s.place, s.name, s.body].filter(Boolean).join(' · ');
    if (label && route.at(-1) !== label) route.push(label);
    for (const { name, distanceM } of s.near ?? []) if (!(distanceM >= nearest.get(name)?.distanceM)) nearest.set(name, { distanceM, at: i });
  });
  // Passed: came closest to it somewhere on the way, not at the start or the end.
  const passed = [...nearest].filter(([, n]) => n.at > 0 && n.at < seen.length - 1).map(([name, n]) => ({ name, closestM: n.distanceM }));
  return { movedM: movedM(first, last), route: route.length > 12 ? [...route.slice(0, 6), '…', ...route.slice(-5)] : route, passed };
}
