/**
 * "Surprise me": a galaxy at random, as v21's button builds it (`$('surprise').onclick`,
 * app23.js:L1743–1760): a random preset, with the seed, tilt, roll, winding, pitch, strokes, whole
 * drawings, plates, pen and the rest drawn afresh, and sometimes a merger, a bright star or an
 * artefact laid on top. The random source is a parameter, so the choice is testable. The draws follow
 * v21's order, but they are not v21's galaxy for the same numbers: a part the engine does not draw
 * (`features`) is skipped together with its draws, so the sequence runs differently from the point
 * where one is skipped, and v21 uses `Math.random` whose stream cannot be replayed. Every number is
 * clamped by the schema.
 */
import { DEF, type Params } from '../core/params';
import { PRESETS } from '../core/presets';
import { sanitise } from '../core/schema';
import type { Features } from './layout';

const round2 = (v: number) => Math.round(v * 100) / 100;

/**
 * `spiralLit` (ADR 0130): the number of arms from one draw `u`, as real spirals have them: a fifth
 * armless (as v21's draw gives), and of the rest two arms 65%, three 18%, four 12% and one 5%
 * (two arms in 60–70% of spirals, three in 15–20%: Hart et al. 2016; Smith et al. 2026). A companion
 * drives a grand-design two-armed spiral (Kendall et al. 2011).
 */
/**
 * `spiralLit` (ADR 0130): the chance a Surprise galaxy whose preset sets no ring draws one. ARRAKIS
 * (Comerón et al. 2014, arXiv:1312.0866) finds inner rings in 35% of disc galaxies, 1.3 times as
 * often in barred ones, and mostly in early types (−1 ≤ T ≤ 7, outer rings −1 ≤ T ≤ 4): `base`
 * weighted by the bar and the bulge. v21 draws 12% whatever the galaxy.
 */
export const LIT_RING_BASE = 0.25;
export function litRingRate(bar: number, bulge: number): number {
  return LIT_RING_BASE * (bar > 0.05 ? 1.15 : 0.88) * (0.7 + 0.75 * Math.min(1, bulge / 0.4));
}

export function litArms(u: number, companion: boolean): number {
  if (u < 0.2) return 0;
  if (companion) return 2;
  const v = (u - 0.2) / 0.8;
  return v < 0.65 ? 2 : v < 0.83 ? 3 : v < 0.95 ? 4 : 1;
}

/** `names`: the presets to pick from (those the page can draw). */
export function surprise(
  r: () => number,
  names: readonly string[],
  features: Features,
  /** `spiralLit` (ADR 0130): arm counts as real spirals have them */
  lit = false,
): { P: Params; preset: string } {
  const preset = names[Math.floor(r() * names.length)] ?? 'Grand design';
  const base: Partial<Params> = PRESETS[preset] ?? {};
  const P = {
    ...DEF,
    ...base,
    seed: 1 + Math.floor(r() * 9999),
    incl: base.incl ?? Math.round(r() * 85),
    pa: Math.round(r() * 180),
    winding: r() < 0.5 ? -1 : 1,
    pitch: base.pitch || Math.round(8 + r() * 30),
    lines: round2(0.3 + r() * 0.7),
    armStyle: r() < 0.3 ? 'drawn' : 'ribbons',
    whole: r() < 0.35 ? Math.round(r() * 60) / 100 : base.whole || 0,
    fgstars: round2(r() * 0.6),
    companions: base.companions || (r() < 0.2 ? 0.6 : 0),
    plates: base.plates || (r() < 0.2 ? (r() < 0.5 ? 'slip' : 'colour') : 'ink'),
    vary: round2(0.3 + 0.7 * r()),
    pen: Math.round((1.6 + 1.8 * r()) * 10) / 10,
  } as Params;
  // v21 sets `lines`, `whole` and `envelope` twice: the later draw wins
  P.lines = r() < 0.8 ? 0.8 : 0;
  P.whole = r() < 0.15 ? 1 : 0;
  P.envelope = r() < 0.15 ? 1 : 0;
  P.arms = base.arms ?? (lit ? litArms(r(), P.companions > 0) : Math.floor(r() * 5));
  P.bar = base.bar ?? (r() < 0.3 ? 0.5 + 0.5 * r() : 0);
  // the ring's draw stays where v21 makes it; under `spiralLit` its chance waits for the bulge
  const uRing = base.ring === undefined ? r() : 1;
  P.bulge = base.bulge ?? Math.round(r() * r() * 60) / 100;
  P.ring = base.ring ?? (uRing < (lit ? litRingRate(P.bar, P.bulge) : 0.12) ? 0.8 : 0);
  P.flocc = base.flocc ?? (r() < 0.25 ? 0.4 + 0.5 * r() : 0);
  if (!features.merger) P.merger = 0;
  else if (!P.merger && r() < 0.22)
    Object.assign(P, {
      merger: 1,
      mRatio: 0.15 + 0.85 * r(),
      mPeri: 0.8 + 1.6 * r(),
      mStage: mergerStage(r()),
      mSpin1: Math.round(r() * 90),
      mSpin2: Math.round(r() * 180),
      mFriction: r() < 0.3 ? 0.7 : 0,
    });
  if (P.merger) {
    // every merger its own pair of galaxies
    const typ = () => {
      const u = r();
      return u < 0.6 ? 'spiral' : u < 0.8 ? 'lenticular' : 'elliptical';
    };
    Object.assign(P, {
      mType1: base.mType1 || typ(),
      mType2: base.mType2 || typ(),
      mArms1: base.mArms1 || 1 + Math.floor(r() * 4),
      mArms2: base.mArms2 || 1 + Math.floor(r() * 4),
      mSize1: round2(0.75 + 0.6 * r()),
      mSize2: round2(0.7 + 0.7 * r()),
      mBar1: r() < 0.25 ? 1 : 0,
      mBar2: r() < 0.2 ? 1 : 0,
      mTilt: base.mTilt ?? Math.round(r() < 0.5 ? r() * 25 : r() * 90),
      mEcc: base.mEcc || round2(0.85 + 0.3 * r()),
    });
  }
  const kinds = ['mixed', 'plain', 'beaded', 'spurred', 'broken', 'dotted'];
  P.stroke = kinds[Math.floor(r() * kinds.length)] ?? 'mixed';
  if (features.stars) {
    if (r() < 0.14) {
      P.ovStar = 0.4 + 0.5 * r();
      P.ovStarD = 1.2 + 1.4 * r();
      P.ovStarA = r() * 360;
    } else P.ovStar = 0;
    const arte = ['trail', 'ghost', 'cosmic'] as const;
    P.ovArtefact = r() < 0.08 ? (arte[Math.floor(r() * 3)] ?? 'none') : 'none';
    if (!base.subject && r() < 0.06)
      Object.assign(P, {
        merger: 0,
        subject: r() < 0.65 ? 'star' : 'artefact',
        artefact: arte[Math.floor(r() * 3)],
        starBright: 0.4 + 0.55 * r(),
        spikes: 0.3 + 0.7 * r(),
        starRings: r() * 0.7,
        bleed: r() < 0.5 ? 0.3 + 0.5 * r() : 0,
      });
  }
  return { P: sanitise(P), preset };
}

/**
 * When in the merger a surprise lands, from one draw: a quarter are still approaching (the two
 * galaxies skipping past each other, -1.2 to 0.2), the rest run from just after the closest
 * approach to late in it (0.3 to 4.5). v21's was 0.3 to 3.8, never before contact.
 */
export function mergerStage(u: number): number {
  return u < 0.25 ? -1.2 + 1.4 * (u / 0.25) : 0.3 + 4.2 * ((u - 0.25) / 0.75);
}

/**
 * `mergerLit` (ADR 0131): Surprise me's elliptical takes its axis ratio from one more draw, after
 * v21's, on the observed spread: apparent b/a of ellipticals runs from about 0.5 to 1 and peaks near
 * 0.75–0.8 (Lambas, Maddox & Loveday 1992; Tremblay & Merritt 1996 find bright ellipticals'
 * intrinsic ratio peaking near 0.75, faint ones' near 0.65), a triangular law on 0.45–1 with its mode
 * at 0.78. The model floors a giant's at 0.6 (`ellipticalFlat`). A preset about a flat elliptical
 * (`bulgeFlat` under 0.6, the cigar) keeps its own; so does every galaxy that is not an elliptical.
 */
export const E_BA = { lo: 0.45, mode: 0.78, hi: 1 } as const;
export function ellipticalAxisRatio(u: number): number {
  const { lo, mode, hi } = E_BA;
  const fc = (mode - lo) / (hi - lo);
  const q =
    u < fc
      ? lo + Math.sqrt(u * (hi - lo) * (mode - lo))
      : hi - Math.sqrt((1 - u) * (hi - lo) * (hi - mode));
  return Math.round(Math.min(0.98, q) * 100) / 100;
}
export function litEllipticalShape(P: Params, preset: string, r: () => number): Params {
  const base: Partial<Params> = PRESETS[preset] ?? {};
  if (!(P.bulge >= 0.95) || (base.bulgeFlat ?? 1) < 0.6) return P;
  return sanitise({ ...P, bulgeFlat: ellipticalAxisRatio(r()) });
}
