import { cbrt, cos, exp, log10, pow, sin } from '../../../core/math/det';
import { bellDraw, draw } from '../../../core/random/chain';
import type { Vector3 } from '../../../core/physics/light/sunlight';
import { gravityM3KgS2 as G } from '../../../core/physics/orbits/period';
import { shortestDay } from '../../../universe/systems/record';
import { add, dot, fbm, len, noise, scale, smooth } from '../../land/terrain/noise';

// source: default rock rubble cohesive scale yielding ~200 m monolith limit and ~10 m/s lobe crush speed
export const DEFAULT_STRENGTH_PA = 1e4;
const CRUSH_BASE_MS = 10;

export type SmallOrigin = 'belt' | 'cold' | 'comet' | 'moon' | 'ring';

export interface SmallBody {
  seed: number;
  massKg: number;
  radiusM: number;
  dayS: number;
  ageGyr: number;
  from: SmallOrigin;
  icy: boolean;
  strengthPa?: number;
}

export type Sort = 'one piece' | 'heap' | 'top' | 'two lobes' | 'round';
export interface Egg { at: Vector3; half: Vector3 }
export interface Bowl { to: Vector3; half: number; deep: number }
export interface Facet { to: Vector3; off: number }

export interface Form {
  sort: Sort;
  eggs: Egg[];
  bowls: Bowl[];
  faces: Facet[];
  ridge: number;
  neck: number;
  lumps: number;
  seed: number;
  size: number;
  blocks: number;
  mass: Vector3;
}

export interface FormReason {
  sort: Sort;
  diameterM: number;
  spinRatio: number;
  monolithLimitM: number;
  roundRadiusM: number;
  impactSpeedMs: number;
  crushSpeedMs: number;
  summary: string;
}

const way = (seed: number, use: string, i = 0): Vector3 => {
  const z = 2 * draw(seed, `${use}-z`, i) - 1;
  const a = 2 * Math.PI * draw(seed, `${use}-a`, i);
  const r = Math.sqrt(1 - z * z);
  return [r * cos(a), r * sin(a), z];
};

const clip = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x));

export const waysRound = (n: number): Vector3[] => Array.from({ length: n }, (_, i) => {
  const z = 1 - (2 * i + 1) / n;
  // source: golden angle 2*pi*(1 - 1/phi)
  const a = i * 2.399963229728653;
  const r = Math.sqrt(1 - z * z);
  return [r * cos(a), r * sin(a), z];
});

const ROUND = waysRound(4000);
const FEW = waysRound(400);

const eggOf = (b: number, c: number): Vector3 => {
  const s = 1 / cbrt(b * c);
  return [s, b * s, c * s];
};

function strengthScales(o: SmallBody) {
  const base = o.icy ? DEFAULT_STRENGTH_PA * 0.45 : DEFAULT_STRENGTH_PA;
  const ratio = clip((o.strengthPa ?? base) / base, 0.05, 25);
  const root = Math.sqrt(ratio);
  return {
    monolithLimitM: 200 * root,
    crushSpeedMs: CRUSH_BASE_MS * root,
    roundStartM: (o.icy ? 1e5 : 1.5e5) * root,
    roundEndM: (o.icy ? 2e5 : 3e5) * root,
  };
}

const forms = new WeakMap<SmallBody, Form>();
export function formOf(o: SmallBody): Form {
  let form = forms.get(o);
  if (!form) forms.set(o, form = shaped(o));
  return form;
}

function shaped(o: SmallBody): Form {
  const s = o.seed;
  const wide = 2 * o.radiusM;
  const minDay = shortestDay(o.massKg, o.radiusM);
  const slow = Math.max(1, o.dayS / minDay);
  const spread = (use: string, mid: number, by: number, lo: number, hi: number) =>
    clip(mid + by * bellDraw(s, `small.${use}`), lo, hi);

  const { monolithLimitM, crushSpeedMs, roundStartM, roundEndM } = strengthScales(o);
  const f: Form = {
    sort: 'heap', eggs: [], bowls: [], faces: [], ridge: 0, neck: 0,
    lumps: 0, seed: s, size: 1, blocks: 0, mass: [0, 0, 0],
  };

  const round = smooth(roundStartM, roundEndM, o.radiusM);
  const drawn = smooth(2e4, 1.1e5, o.radiusM);
  const meet = Math.sqrt(2 * G * o.massKg / o.radiusM);
  const born = o.from === 'comet' ? 0.5 : o.from === 'cold' ? 0.35 : o.from === 'ring' ? 0.25 : 0.14;
  const meetRatio = meet / crushSpeedMs;
  const twins = born / (1 + meetRatio * meetRatio);
  // source: Pravec & Harris spin barrier; 0.75 margin accounts for surface lumps and craters
  const longest = Math.max(1, 0.75 * slow * slow);
  const calm = smooth(1, 1.6, slow);

  const held = (b: number, c: number): Vector3 => {
    const least = Math.min(0.985, 1.3 / (slow * slow));
    if (b * c < least) {
      c = Math.min(b, Math.max(c, least / b));
      if (b * c < least) b = c = Math.sqrt(least);
    }
    return eggOf(b, c);
  };

  if (wide < monolithLimitM) {
    f.sort = 'one piece';
    f.eggs = [{ at: [0, 0, 0], half: eggOf(spread('width', 0.72, 0.1, 0.45, 0.95), spread('height', 0.5, 0.09, 0.3, 0.7)) }];
    f.lumps = 0.02;
    const n = 11 + Math.floor(8 * draw(s, 'small.faces'));
    for (let i = 0; i < n; i++) f.faces.push({ to: way(s, 'small.face', i), off: 0.6 + 0.3 * draw(s, 'small.face-off', i) });
  } else if (round >= 1) {
    f.sort = 'round';
    f.eggs = [{ at: [0, 0, 0], half: eggOf(1, clip(1 - 1.25 / (slow * slow), 0.5, 1)) }];
    f.lumps = 0.004;
  } else if (draw(s, 'small.lobes') < (1 - round) * twins && longest > 1.75) {
    const q = spread('second', 0.75, 0.14, 0.45, 1);
    const sunk = spread('sunk', 0.85, 0.035, 0.76, 0.92);
    const a = eggOf(spread('width', 0.88, 0.07, 0.7, 1), spread('height', 0.78, 0.08, 0.6, 0.95));
    const b = eggOf(spread('width-2', 0.88, 0.07, 0.7, 1), spread('height-2', 0.8, 0.08, 0.6, 0.95)).map(x => x * q) as Vector3;
    const lean = 0.18 * bellDraw(s, 'small.lean');
    f.sort = 'two lobes';
    f.eggs = [
      { at: [-sunk * a[0], 0, 0], half: a },
      { at: [sunk * b[0] * cos(lean), sunk * b[0] * sin(lean), 0.06 * bellDraw(s, 'small.off') * q], half: b },
    ];
    f.lumps = 0.05;
    f.neck = clip(0.35 + 0.11 * o.ageGyr + 0.08 * bellDraw(s, 'small.neck'), 0.25, 1.05) * q;
  } else if (!o.icy && wide < 6000 && slow < 1.7 && draw(s, 'small.top') < 0.85) {
    f.sort = 'top';
    f.eggs = [{ at: [0, 0, 0], half: held(spread('width', 0.96, 0.025, 0.88, 1), spread('height', 0.88, 0.04, 0.78, 0.95)) }];
    f.ridge = (0.05 + 0.05 * draw(s, 'small.ridge')) * (0.35 + 0.65 * smooth(1.05, 1.3, slow));
    f.lumps = 0.018 + 0.012 * calm;
  } else {
    const b = Math.max(spread('width', 0.72, 0.12, 0.42, 0.97), 1 / longest);
    f.eggs = [{ at: [0, 0, 0], half: held(b, Math.min(b, spread('height', 0.58, 0.1, 0.36, 0.9))) }];
    f.lumps = 0.035 + 0.04 * calm;
  }

  if (drawn > 0 && round < 1 && f.eggs.length === 1) {
    f.lumps *= (1 - 0.55 * drawn) * (1 - 0.85 * round);
    const halfExp = (1 - 0.35 * drawn) * (1 - 0.8 * round);
    f.eggs[0]!.half = f.eggs[0]!.half.map(x => pow(x, halfExp)) as Vector3;
  }

  if (f.sort !== 'one piece' && f.sort !== 'round') {
    const most = clip(0.1 * pow(wide / 330, 0.43), 0.06, 0.85);
    const n = Math.round((f.sort === 'top' ? 1 : 2 + 5 * draw(s, 'small.hits')) * clip(o.ageGyr / 3, 0.3, 1.2));
    for (let i = 0; i < n; i++) {
      const bd = draw(s, 'small.bowl', i);
      const half = most * (0.5 + 0.5 * bd * Math.sqrt(bd));
      if (half > 0.12) {
        f.bowls.push({
          to: way(s, 'small.bowl-to', i),
          half,
          deep: half * (0.22 + 0.12 * draw(s, 'small.bowl-deep', i)) * (1 - 0.55 * drawn),
        });
      }
    }
  }

  f.blocks = f.sort === 'one piece' ? 0.04
    : f.sort === 'round' ? 0.03
      : o.icy ? 0.08
        : clip(0.34 - 0.06 * log10(Math.max(wide, 10) / 300), 0.06, 0.4);

  let v = 0;
  const m: Vector3 = [0, 0, 0];
  for (const d of ROUND) {
    const r = bare(f, d);
    const q = r * r * r;
    v += q;
    for (let k = 0; k < 3; k++) m[k]! += 0.75 * q * r * d[k]!;
  }
  f.size = 1 / cbrt(v / ROUND.length);
  f.mass = scale(m, f.size / v);
  return f;
}

function through(e: Egg, d: Vector3): number {
  let A = 0, B = 0, C = -1;
  for (let k = 0; k < 3; k++) {
    const h = 1 / (e.half[k]! * e.half[k]!);
    A += d[k]! * d[k]! * h;
    B -= d[k]! * e.at[k]! * h;
    C += e.at[k]! * e.at[k]! * h;
  }
  return (-B + Math.sqrt(Math.max(B * B - A * C, 0))) / A;
}

function bare(f: Form, d: Vector3): number {
  let r = through(f.eggs[0]!, d);
  if (f.eggs[1]) {
    const q = through(f.eggs[1], d);
    const k = f.neck;
    const x = clip(0.5 + 0.5 * (q - r) / k, 0, 1);
    r = r + (q - r) * x + k * x * (1 - x);
  }
  f.faces.forEach((c, i) => {
    const u = dot(d, c.to);
    if (!(u > 0.05)) return;
    const at = c.off / u * (1 + 0.05 * fbm(d, 0.9, 1, 0.8, 0.03, f.seed % 65536 + 700 + 31 * i, 0.1));
    const chip = 0.035 + 0.05 * Math.max(0, noise(d[0] * 7 + i, d[1] * 7, d[2] * 7, f.seed % 65536 + 40));
    const x = clip(0.5 + 0.5 * (at - r) / chip, 0, 1);
    r = at + (r - at) * x - chip * x * (1 - x);
  });
  if (f.ridge) {
    const waist = (1 + 0.35 * noise(d[0] * 1.7, d[1] * 1.7, 3.3, f.seed % 65536 + 60))
      * exp(-(Math.sqrt(d[2] * d[2] + 0.0049) - 0.07) / 0.17) - 0.35;
    r *= 1 + f.ridge * waist;
  }
  if (f.lumps) r *= 1 + f.lumps * fbm(d, 1.1, 1, 1.15, 0.04, f.seed % 65536, 0.12);

  let cut = 0, rim = 0;
  for (const b of f.bowls) {
    const t = len(add(scale(d, r), scale(b.to, -r))) / b.half;
    if (t > 1.7) continue;
    cut = Math.max(cut, b.deep * (1 - smooth(0.15, 1.15, t)));
    const rt = (t - 1.15) / 0.25;
    rim = Math.max(rim, 0.1 * b.deep * exp(-(rt * rt)));
  }
  return Math.max(r - cut + rim * (1 - smooth(0, 0.03, cut)), 0.08);
}

export const reach = (f: Form, d: Vector3): number => f.size * bare(f, d);

export function longOver(f: Form): number {
  const at = FEW.map(d => scale(d, reach(f, d)));
  const widths = FEW.filter((_, i) => i % 5 === 0).map(u => {
    let a = -Infinity, b = Infinity;
    for (const p of at) {
      const x = dot(p, u);
      if (x > a) a = x;
      if (x < b) b = x;
    }
    return a - b;
  });
  return Math.max(...widths) / Math.min(...widths);
}

const widths = new WeakMap<Form, { least: number; most: number }>();
function widthsOf(f: Form) {
  const had = widths.get(f);
  if (had) return had;
  let least = Infinity, most = 0;
  for (const d of FEW) { const at = reach(f, d); least = Math.min(least, at); most = Math.max(most, at); }
  const made = { least, most };
  widths.set(f, made);
  return made;
}
export function boundsOf(f: Form, radiusM: number): { lowM: number; highM: number; minRadiusM: number; maxRadiusM: number } {
  const { least, most } = widthsOf(f), lo = radiusM * least, hi = radiusM * most;
  const lowM = Math.max(1.4 * (lo - radiusM) - 0.12 * radiusM, -0.95 * radiusM);
  const highM = 1.12 * (hi - radiusM) + 0.06 * radiusM;
  return { lowM, highM, minRadiusM: lo, maxRadiusM: hi };
}

export function explainForm(o: SmallBody, f: Form = formOf(o)): FormReason {
  const diameterM = 2 * o.radiusM;
  const spinRatio = o.dayS / shortestDay(o.massKg, o.radiusM);
  const { monolithLimitM, crushSpeedMs, roundEndM } = strengthScales(o);
  const impactSpeedMs = Math.sqrt(2 * G * o.massKg / o.radiusM);
  const summary = f.sort === 'one piece'
    ? `Solid fragment (${diameterM.toFixed(0)} m < ${monolithLimitM.toFixed(0)} m monolith limit) held by material strength`
    : f.sort === 'round'
      ? `Self-gravity exceeds strength (${(o.radiusM / 1e3).toFixed(0)} km >= ${(roundEndM / 1e3).toFixed(0)} km), relaxed to an oblate spheroid`
      : f.sort === 'two lobes'
        ? `Contact binary: mutual fall speed ${impactSpeedMs.toFixed(1)} m/s < ${crushSpeedMs.toFixed(1)} m/s crush speed, neck filled over ${o.ageGyr.toFixed(1)} Gyr`
        : f.sort === 'top'
          ? `Fast-spinning rubble pile (period ${spinRatio.toFixed(2)}x spin barrier) with loose regolith gathered in a waist ridge`
          : `Rubble pile held by self-gravity (period ${spinRatio.toFixed(2)}x spin barrier), shaped by ${f.bowls.length} large impacts`;
  return { sort: f.sort, diameterM, spinRatio, monolithLimitM, roundRadiusM: roundEndM, impactSpeedMs, crushSpeedMs, summary };
}
