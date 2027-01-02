// source: cloud/giant-descent src/volume.rs (plumes, inside, build): the towers of one storm, strung along a line, old and low at one end.
import { lump, ramp, type Grain } from './grain';
import type { Layer, Reach } from './shape';

export interface Tower { readonly eastKm: number; readonly northKm: number; readonly radiusKm: number; readonly footKm: number; readonly topKm: number; readonly leanEast: number; readonly leanNorth: number; readonly spread: number; readonly salt: number }
export interface Storm { readonly eastKm: number; readonly northKm: number; readonly strength: number; readonly leanEast: number; readonly leanNorth: number }

export function towersOf(storm: Storm, decks: readonly Layer[], stormDeck: number, ceilingKm: number, unit: number, draw: (use: string, index: number) => number): Tower[] {
  const d = decks[stormDeck]!, top = decks[0]!.baseKm + decks[0]!.thickKm, strength = Math.min(1, Math.max(0.15, storm.strength));
  const big = (4.5 + 13 * draw('size', 0) ** 3 + 5 * strength) * unit;
  const high = Math.min(d.baseKm + (top - d.baseKm) * (0.62 + 0.62 * strength * (0.5 + 0.5 * draw('height', 0))) + 0.35 * big * strength, ceilingKm - 0.6 * big);
  const many = 5 + Math.floor(draw('many', 0) * 7), heading = draw('heading', 0) * 6.28;
  return Array.from({ length: many }, (_, k) => {
    const rr = (use: string) => draw(use, k);
    const age = k / many, way = heading + (rr('way') - 0.5) * 2.4, away = k === 0 ? 0 : big * (0.55 + 3.0 * age);
    const share = k === 0 ? 1 : Math.max(1 - 0.75 * age * (0.5 + rr('fade')), 0.22);
    const width = big * (k === 0 ? 1 : Math.max(0.24 + 0.55 * rr('width') * (1 - 0.4 * age), 0.2));
    const topKm = d.baseKm + 0.2 * d.thickKm + (high - d.baseKm) * share;
    return {
      eastKm: storm.eastKm + away * Math.cos(way), northKm: storm.northKm + away * Math.sin(way), radiusKm: Math.max(width, 0.15 * (topKm - d.baseKm)),
      footKm: d.baseKm - 0.1 * d.thickKm, topKm, leanEast: storm.leanEast, leanNorth: storm.leanNorth,
      spread: topKm > decks[0]!.baseKm + 0.2 * decks[0]!.thickKm ? 0.55 + 0.7 * rr('spread') : 0.1, salt: Math.floor(rr('salt') * 9999),
    };
  });
}

export function inside(p: Tower, grain: Grain, x: number, y: number, z: number): number {
  const t = (z - p.footKm) / (p.topKm - p.footKm);
  if (t < -0.15 || z > p.topKm + 0.9 * p.radiusKm) return -9;
  const up = z - p.footKm, height = p.topKm - p.footKm, lean = up * (0.35 + 0.65 * t);
  const dx = x - p.eastKm - p.leanEast * lean, dy = y - p.northKm - p.leanNorth * lean;
  const billow = 0.86 + 0.20 * grain.raw(z / (1.1 * p.radiusKm) + 7, p.salt * 0.13, 0.5, p.salt) + 0.10 * grain.raw(z / (0.45 * p.radiusKm), p.salt * 0.17, 1.5, p.salt);
  const depth = 0.42 * Math.min(height, 3 * p.radiusKm), o = (z - (p.topKm - depth)) / depth, swell = p.spread * ramp(0, 0.55, o);
  const down = (dx * p.leanEast + dy * p.leanNorth) / Math.max(Math.hypot(p.leanEast, p.leanNorth), 1e-4);
  const r = p.radiusKm * (billow + swell + 0.8 * swell * ramp(0, 2 * p.radiusKm, down)) * (0.72 + 0.28 * ramp(0, 0.5, t));
  const cap = p.radiusKm * (0.9 + 0.5 * swell), middle = p.topKm - cap, over = z > middle ? ((z - middle) / cap) ** 2 : 0;
  return 1 - Math.sqrt((dx * dx + dy * dy) / (r * r) + over) - 4 * Math.max(0.12 - t, 0);
}

export function towerShare(towers: readonly Tower[], grain: Grain, x: number, y: number, z: number, { unit: u, cellKm: cell }: Reach, halfKm: number): number {
  let deepest = -9, radius = 1;
  for (const p of towers) {
    const f = inside(p, grain, x, y, z) * p.radiusKm;
    if (f > deepest) { deepest = f; radius = p.radiusKm; }
  }
  if (!(deepest > -1.3 * Math.min(radius, 9 * u) - 1.2 * cell - halfKm)) return 0;
  const coarse = Math.max(cell, halfKm);
  let lost = 0, rough = 0;
  [[0.95, 0.24], [0.50, 0.17], [0.25, 0.10], [0.12, 0.05]].forEach(([wave, height], m) => {
    const l = wave! * Math.max(Math.min(radius, 16 * u), 5 * u), amp = height! * Math.min(radius, 16 * u), kept = ramp(2.0, 3.6, l / coarse);
    if (kept < 1) lost += (1 - kept) * amp * amp * 0.4;
    if (kept > 0) rough += kept * amp * lump(grain.raw(x / l, y / l, z / (0.9 * l) + 0.21, 80 + m));
  });
  const w = Math.max(Math.sqrt(lost) + 1.15 * coarse, 0.5 * u), soft = w - 0.35 * u;
  return ramp(-w, w, deepest + rough + 0.13 * radius - 0.45 * soft + 0.3 * w) ** 3 * radius * radius / (radius * radius + 0.55 * soft * soft);
}
