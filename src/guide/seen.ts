/**
 * What the engine must answer when the shutter closes, and when a thing counts as photographed. No picture recognition: the engine drew it,
 * so it knows. The rule is meant to be fair rather than strict: what a person would call "a picture of X" should pass.
 */
import type { Page, Reading } from './record';

/** One thing in one picture. Everything here comes from the frame just drawn or from the record at that moment. */
export interface Sight {
  /** Address of the thing, as in a page's id. */ id: string;
  /** Real kinds this thing is one of ('red-dwarf', 'open-cluster'), for the universe's guide. */ kinds?: readonly string[];
  /** Pixels in which it is the first thing met (volumes: in which it gives over a tenth of the light). */ pixels: number;
  /** Longest side of the box round those pixels, px. */ across: number;
  /** Pixels it would have with nothing before it and no edge of the picture; from its bounds. */ whole: number;
  /** Width of the blur on it, px: focus, movement and seeing together. */ blur: number;
  /** Mean light on it as a share of what the picture can hold: 0 black, 1 burnt out. */ light: number;
  /** Signal over noise of its whole light: decides for points, and in bands other than the visible. */ signal: number;
  /** Metres from the camera. */ distance: number;
  /** Is the sun under its horizon? */ night?: boolean;
  /** What it is doing at this moment, from its plan: 'transit', 'flower open', 'moult'. */ doing?: readonly string[];
}
export type Measured = 'size' | 'distance' | 'light' | 'spectrum' | 'speed' | 'temperature';
export interface Picture {
  /** Of the saved scene; the album keeps the picture itself. */ id: string;
  /** Moment of the clock. */ time: bigint;
  /** 'visible', 'infrared', 'ultraviolet', 'xray', 'radio' or 'sound'. */ band: string;
  width: number; height: number;
  /** World seconds in the picture: a long exposure or a film shows movement. */ span: number;
  sights: readonly Sight[];
  /** What the visitor measured in it, by thing. */ measured?: Readonly<Record<string, readonly Measured[]>>;
}

export const FAIR = {
  /** At least this share of what could be seen of it must be free. */ free: 0.3,
  /** Its blur may be this share of its size. */ blur: 0.2,
  /** Neither lost in the dark nor burnt out. */ light: [0.012, 0.985] as const,
  /** Signal over noise at which a point of light is sure: the usual 5. */ signal: 5,
  /** Fewest pixels that can show anything. */ pixels: 60,
  /** Near: fills this share of the picture's height. */ near: 0.4,
  /** For a scale, a neighbour's true size is within this factor. */ scale: 40,
} as const;

export type Verdict = { ok: true } | { ok: false; why: 'too small' | 'behind something' | 'not sharp' | 'too dark' | 'too bright' | 'wrong moment' | 'not in this band' };
/** Does this picture open the page? The reason is for a quiet word at the picture, never an alarm. */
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
/** Earlier pictures of the same thing, as far as `motion` asks. */
export interface Before { time: bigint; band: string }

const BANDS: Readonly<Record<string, Reading>> = { infrared: 'infrared', ultraviolet: 'ultraviolet', xray: 'xray', radio: 'radio', sound: 'sound' };
/**
 * What this picture could really teach about the thing. `sizeOf` gives the true size of neighbours that are pages already photographed;
 * `turnS` is the time in which the thing visibly changes (its period or stride), if it does.
 */
export function readings(page: Page, s: Sight, p: Picture, more: { sizeOf?: (id: string) => number | undefined; turnS?: number; before?: readonly Before[] } = {}): Reading[] {
  if (!counts(page, s, p).ok) return [];
  const out = new Set<Reading>(), band = BANDS[p.band];
  // What is plain to see is learned in visible light, or in the band the thing can only be told in. Else the page opens with its name and that band's line.
  if (band) out.add(band);
  if (!band || page.rule.bands && !page.rule.bands.includes('visible')) out.add('plain');
  if (!page.rule.point && s.across >= FAIR.near * p.height && s.blur <= 0.02 * s.across) out.add('near');
  if (s.night) out.add('night');
  if (page.moment && s.doing?.includes(page.moment.doing)) out.add('moment');
  if (more.turnS) {
    // A long exposure of an eighth of its period shows it move; so do two pictures that far apart.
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
/**
 * What the visitor is told: the readings of a picture that opens or enriches the page, or nothing. A still picture of a thing that hides
 * gives the same nothing as a picture of a stone: there is no "almost", or the guide would tell which stones are alive.
 */
export function learned(page: Page, s: Sight, p: Picture, more: Parameters<typeof readings>[3] = {}, open = false): Reading[] {
  const got = readings(page, s, p, more);
  return !open && page.rule.proof && !page.rule.proof.some(r => got.includes(r)) ? [] : got;
}
/** How good a plate it is, 0 to 1: sharp, large but whole, well lit. Only used to offer a better plate; the visitor decides. */
export function quality(s: Sight, p: Picture) {
  const fill = Math.min(1, s.across / (0.6 * p.height)), over = Math.min(1, s.pixels / Math.max(1, s.whole)), sharp = 1 / (1 + 12 * s.blur / Math.max(1, s.across)), lit = 1 - Math.min(1, Math.abs(s.light - 0.4) * 1.6);
  return Math.sqrt(fill) * over * sharp * (0.4 + 0.6 * lit);
}
