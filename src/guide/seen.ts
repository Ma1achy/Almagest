import type { Page, Reading } from './record';

export interface Sight {
    id: string;
    kinds?: readonly string[];
    pixels: number;
    across: number;
  /** Pixels it would have with nothing before it and no edge of the picture; from its bounds. */ whole: number;
    blur: number;
    light: number;
    signal: number;
  /** Metres from the camera. */ distance: number;
    night?: boolean;
    doing?: readonly string[];
}
export type Measured = 'size' | 'distance' | 'light' | 'spectrum' | 'speed' | 'temperature';
export interface Picture {
    id: string;
    time: bigint;
    band: string;
  width: number; height: number;
    span: number;
  sights: readonly Sight[];
    measured?: Readonly<Record<string, readonly Measured[]>>;
}

export const FAIR = {
    free: 0.3,
    blur: 0.2,
    light: [0.012, 0.985] as const,
    signal: 5,
    pixels: 60,
    near: 0.4,
    scale: 40,
} as const;

export type Verdict = { ok: true } | { ok: false; why: 'too small' | 'behind something' | 'not sharp' | 'too dark' | 'too bright' | 'wrong moment' | 'not in this band' };
export function counts(page: Page, s: Sight, p: Picture): Verdict {
  const r = page.rule, no = (why: Exclude<Verdict, { ok: true }>['why']): Verdict => ({ ok: false, why });
  if (r.bands && !r.bands.includes(p.band)) return no('not in this band');
  if (r.doing && !s.doing?.includes(r.doing)) return no('wrong moment');
  if (r.point) return s.signal >= FAIR.signal ? { ok: true } : no('too dark');
  if (s.pixels < FAIR.pixels || s.across < r.across * p.height) return no('too small');
  if (s.pixels < FAIR.free * s.whole) return no('behind something');
  if (s.blur > FAIR.blur * s.across) return no('not sharp');
  if (s.light < FAIR.light[0] && s.signal < 2 * FAIR.signal) return no('too dark');
  if (s.light > FAIR.light[1]) return no('too bright');
  return { ok: true };
}
export interface Before { time: bigint; band: string }

const BANDS: Readonly<Record<string, Reading>> = { infrared: 'infrared', ultraviolet: 'ultraviolet', xray: 'xray', radio: 'radio', sound: 'sound' };
export function readings(page: Page, s: Sight, p: Picture, more: { sizeOf?: (id: string) => number | undefined; turnS?: number; before?: readonly Before[] } = {}): Reading[] {
  if (!counts(page, s, p).ok) return [];
  const out = new Set<Reading>(), band = BANDS[p.band];
  if (band) out.add(band);
  if (!band || page.rule.bands && !page.rule.bands.includes('visible')) out.add('plain');
  if (!page.rule.point && s.across >= FAIR.near * p.height && s.blur <= 0.02 * s.across) out.add('near');
  if (s.night) out.add('night');
  if (page.moment && s.doing?.includes(page.moment.doing)) out.add('moment');
  if (more.turnS) {
    const far = more.turnS / 8;
    if (p.span >= far || more.before?.some(b => Math.abs(Number(p.time - b.time)) / 4294967296 >= far)) out.add('motion');
  }
  if (page.size && more.sizeOf) for (const o of p.sights) {
    if (o.id === s.id) continue;
    const size = more.sizeOf(o.id);
    if (size && size < page.size * FAIR.scale && page.size < size * FAIR.scale && o.across >= 0.01 * p.height && o.distance < 1.5 * s.distance && s.distance < 1.5 * o.distance) { out.add('scale'); break; }
  }
  if (p.measured?.[s.id]?.length) out.add('measure');
  return [...out];
}
export function learned(page: Page, s: Sight, p: Picture, more: Parameters<typeof readings>[3] = {}, open = false): Reading[] {
  const got = readings(page, s, p, more);
  return !open && page.rule.proof && !page.rule.proof.some(r => got.includes(r)) ? [] : got;
}
/** How good a plate it is, 0 to 1: sharp, large but whole, well lit. Only used to offer a better plate; the visitor decides. */
export function quality(s: Sight, p: Picture) {
  const fill = Math.min(1, s.across / (0.6 * p.height)), over = Math.min(1, s.pixels / Math.max(1, s.whole)), sharp = 1 / (1 + 12 * s.blur / Math.max(1, s.across)), lit = 1 - Math.min(1, Math.abs(s.light - 0.4) * 1.6);
  return Math.sqrt(fill) * over * sharp * (0.4 + 0.6 * lit);
}
