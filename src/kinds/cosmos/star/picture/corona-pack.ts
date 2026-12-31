import { lightSpeedMS, parsecM } from '../../../../core/physics/constants';
import type { Bands } from '../../../../core/physics/light/emission/bands';
import { lineShare, NEBULA_RED, OXYGEN } from '../../../../core/physics/light/emission/lines';
import { W_M2_HZ_PER_NMGY } from '../../../../core/physics/light/planck';
import type { Vector3 } from '../../../../core/physics/light/sunlight';
import { mulberry32 } from '../../../../core/random/mulberry';
import { gaussian } from '../../../../core/random/scene';
import type { Sphere } from '../../../../engine/simulate/worlds/scene';
import { LAYER_TEXELS } from '../../../../engine/render/worlds/layers';
import type { Eruption } from '../../../../makers/cosmos/magnetism/star/look';
import { SOURCE, type SunNow } from '../../../../makers/cosmos/magnetism/star/sun-rows';
import type { Draw } from '../../../../makers/cosmos/magnetism/star/sun-groups';
import { ASTROPHAGE_CELL } from '../../../../makers/life/star-life/constants';
import { KEPT, POINTS as ARC_POINTS, WAY } from '../../../../makers/life/star-life/growth/strand';
import { lumpAt, makeArc, type ArcAsk, type ArcMade } from '../../../../makers/life/star-life/flight/arc';
import { shellRadius, type ShellLook } from '../../../../universe/systems/stars/nova';
import { seconds, steps, window, type Moment } from '../../../../universe/time/clock';
import { threadAsks } from '../corona/active-regions';
import { curtain, fibrils, spicules, type Curves } from '../corona/curves';
import { COLUMN, familyLight } from '../corona/lines';
import { prominences } from '../corona/prominences';
import { makePulsarWebThreads, WEB_ALONG, type PulsarWebThreadsMade } from '../corona/pulsar-web-threads';
import { ALONG, makeShell, type ShellMade } from '../corona/shell-points';
import { makeThreads, POINTS, type ThreadAsk } from '../corona/threads/lines';
import { ThreadRows } from '../corona/threads/rows';
import { eruptionsAt, fewer, frontRows, LINE_LAYERS, ropeThreads, type LinesMade } from '../corona/white';
import { pulsarWebLineBrightnessNmgy } from './pulsar-web';
import type { PulsarWebTrait } from '../../../../universe/systems/stars/pulsar-nebula';
import type { StarLifeTrait } from './records';

// source: src/kinds/cosmos/star/corona/index.wgsl table offsets
export const CORONA_POLES_OFFSET = 17;
export const CORONA_LINES_OFFSET = 2701;
export const CORONA_BELT_OFFSET = 54020;
export const CORONA_EUV_TEXELS = LAYER_TEXELS;
export const CORONA_WHITE_TEXELS = CORONA_BELT_OFFSET + LAYER_TEXELS;

export interface ThreadSet {
  readonly points: Float32Array<ArrayBuffer>;
  readonly perCurve: number;
}

export interface ThreadLayer {
  readonly sets: readonly ThreadSet[];
  readonly limbMod: boolean;
}

export interface ThreadOverEye {
  readonly eye: Vector3;
  readonly right: Vector3;
  readonly up: Vector3;
  readonly ahead: Vector3;
  readonly focal: number;
}

export interface ThreadPassData {
  readonly viewRows: Float32Array<ArrayBuffer>;
  readonly sets: readonly ThreadSet[];
  readonly layers?: readonly ThreadLayer[];
  readonly overEye?: ThreadOverEye;
  readonly scalePow2: number;
  readonly kind: 'euv' | 'cme' | 'nova' | 'halpha' | 'petrova' | 'pulsar-web';
}

const xyz = (v: readonly number[]): { x: number; y: number; z: number } => ({ x: v[0]!, y: v[1]!, z: v[2]! });

const coronaHours = (moment: Moment): number => window(moment, steps(3600 * 65536)).share * 65536;

export function packEuvCoronaRows(
  sphere: Sphere,
  now: SunNow,
  moment: Moment,
  row: number,
  view: (v: readonly number[]) => Vector3,
  bands: Bands,
): Float32Array<ArrayBuffer> {
  const out = new Float32Array(CORONA_EUV_TEXELS * 4);
  const axes = sphere.star!.axes;
  const ax0 = view(axes.slice(0, 3));
  const ax1 = view(axes.slice(3, 6));
  const ax2 = view(axes.slice(6, 9));
  const poles = now.poles.slice(0, CORONA_LINES_OFFSET - CORONA_POLES_OFFSET);
  out.set([ax0[0], ax0[1], ax0[2], row], 0);
  out.set([ax1[0], ax1[1], ax1[2], 0], 4);
  out.set([ax2[0], ax2[1], ax2[2], 0], 8);
  out.set([now.laws.mm, (sphere.star!.seed >>> 0) % 4096, coronaHours(moment), 0], 12);
  out.set([now.laws.super, sphere.temperatureK, poles.length, COLUMN], 16);
  const families = familyLight(bands);
  for (let i = 0; i < 5; i++) {
    const f = families[i]!;
    out.set([f[0], f[1], f[2], 0], 4 * (5 + i));
  }
  for (let i = 0; i < poles.length; i++) {
    const p = poles[i]!;
    out.set([p.at[0], p.at[1], p.at[2], p.q], 4 * (CORONA_POLES_OFFSET + i));
  }
  return out;
}

export function packWhiteCoronaRows(
  sphere: Sphere,
  now: SunNow,
  moment: Moment,
  row: number,
  view: (v: readonly number[]) => Vector3,
  glowNmgy: Vector3,
  linesMade: LinesMade,
  eruptions: readonly Eruption[],
  occulter: readonly [number, number] = [0, 0],
): Float32Array<ArrayBuffer> {
  const out = new Float32Array(CORONA_WHITE_TEXELS * 4);
  const axes = sphere.star!.axes;
  const ax0 = view(axes.slice(0, 3));
  const ax1 = view(axes.slice(3, 6));
  const ax2 = view(axes.slice(6, 9));
  const poles = now.poles.slice(0, CORONA_LINES_OFFSET - CORONA_POLES_OFFSET);
  const activeFronts = eruptions.slice(0, 2);
  out.set([ax0[0], ax0[1], ax0[2], row], 0);
  out.set([ax1[0], ax1[1], ax1[2], 0], 4);
  out.set([ax2[0], ax2[1], ax2[2], 0], 8);
  out.set([now.laws.mm, (sphere.star!.seed >>> 0) % 4096, coronaHours(moment), 1], 12);
  out.set([now.laws.super, sphere.temperatureK, poles.length, 1], 16);
  out.set([glowNmgy[0], glowNmgy[1], glowNmgy[2], 0], 20);
  out.set([occulter[0], occulter[1], activeFronts.length, 0], 40);
  for (let j = 0; j < activeFronts.length; j++) {
    out.set(frontRows(activeFronts[j]!), 4 * (11 + 3 * j));
  }
  for (let i = 0; i < poles.length; i++) {
    const p = poles[i]!;
    out.set([p.at[0], p.at[1], p.at[2], p.q], 4 * (CORONA_POLES_OFFSET + i));
  }
  const lineLimit = Math.min(linesMade.lines.length, LINE_LAYERS * LAYER_TEXELS * 4);
  out.set(linesMade.lines.subarray(0, lineLimit), CORONA_LINES_OFFSET * 4);
  const beltLimit = Math.min(linesMade.belt.length, LAYER_TEXELS * 4);
  out.set(linesMade.belt.subarray(0, beltLimit), CORONA_BELT_OFFSET * 4);
  return out;
}

export function starEruptions(sphere: Sphere, now: SunNow, moment: Moment): Eruption[] {
  if (sphere.star?.thrown) return [sphere.star.thrown];
  return eruptionsAt(sphere.star!.seed >>> 0, now.pairs, now.laws.mm, moment);
}

function ownFromView(axes: readonly number[], view: (v: readonly number[]) => Vector3): (v: readonly number[]) => Vector3 {
  const ax = [0, 1, 2].map(i => view(axes.slice(3 * i, 3 * i + 3)));
  return v => [
    ax[0]![0] * v[0]! + ax[0]![1] * v[1]! + ax[0]![2] * v[2]!,
    ax[1]![0] * v[0]! + ax[1]![1] * v[1]! + ax[1]![2] * v[2]!,
    ax[2]![0] * v[0]! + ax[2]![1] * v[1]! + ax[2]![2] * v[2]!,
  ];
}

function seededDraw(seed: number): Draw {
  const u = mulberry32((Math.imul(seed, 0x9e3779b1) ^ 0x5bd1e995) >>> 0);
  return { u, n: () => gaussian(u) };
}

function padSixToEight(curves: Curves): ThreadSet | undefined {
  const vertexCount = Math.floor(curves.data.length / 6);
  if (vertexCount < curves.points) return undefined;
  const out = new Float32Array(vertexCount * 8);
  for (let i = 0; i < vertexCount; i++) {
    const src = i * 6;
    const dst = i * 8;
    out[dst] = curves.data[src]!;
    out[dst + 1] = curves.data[src + 1]!;
    out[dst + 2] = curves.data[src + 2]!;
    out[dst + 3] = curves.data[src + 3]!;
    out[dst + 4] = curves.data[src + 4]!;
    out[dst + 5] = curves.data[src + 5]!;
  }
  return { points: out, perCurve: curves.points };
}

// source: cloud/stars-look-3 stars-look/chromo.py layers() back-to-front depth bucketing
function splitCurtainLayers(curves: Curves, eyeStar: Vector3, sliceCount = 5): ThreadSet[] {
  const m = curves.points;
  const strandCount = Math.floor(curves.data.length / (6 * m));
  if (strandCount === 0) return [];
  const midIdx = m >> 1;
  const order = Array.from({ length: strandCount }, (_, i) => {
    const o = (i * m + midIdx) * 6;
    const dx = curves.data[o]! - eyeStar[0];
    const dy = curves.data[o + 1]! - eyeStar[1];
    const dz = curves.data[o + 2]! - eyeStar[2];
    return { i, dist2: dx * dx + dy * dy + dz * dz };
  });
  order.sort((a, b) => b.dist2 - a.dist2);
  const out: ThreadSet[] = [];
  for (let s = 0; s < sliceCount; s++) {
    const from = Math.floor((s * strandCount) / sliceCount);
    const to = Math.floor(((s + 1) * strandCount) / sliceCount);
    if (to <= from) continue;
    const buf = new Float32Array((to - from) * m * 8);
    let dst = 0;
    for (let k = from; k < to; k++) {
      const base = order[k]!.i * m * 6;
      for (let j = 0; j < m; j++) {
        const src = base + j * 6;
        buf[dst] = curves.data[src]!;
        buf[dst + 1] = curves.data[src + 1]!;
        buf[dst + 2] = curves.data[src + 2]!;
        buf[dst + 3] = curves.data[src + 3]!;
        buf[dst + 4] = curves.data[src + 4]!;
        buf[dst + 5] = curves.data[src + 5]!;
        dst += 8;
      }
    }
    out.push({ points: buf, perCurve: m });
  }
  return out;
}

export function packHAlphaThreadPass(
  sphere: Sphere,
  now: SunNow,
  moment: Moment,
  eyeRadiiCam: Vector3,
  view: (v: readonly number[]) => Vector3,
  width: number,
  height: number,
  focalPx: number,
  getCached: (key: string, build: () => Curves) => Curves | undefined = (_, build) => build(),
): ThreadPassData | undefined {
  const own = ownFromView(sphere.star!.axes, view);
  const eyeStar = own([-eyeRadiiCam[0], -eyeRadiiCam[1], -eyeRadiiCam[2]]);
  const rightStar = own([1, 0, 0]);
  const upStar = own([0, 1, 0]);
  const aheadStar = own([0, 0, -1]);
  const eyeLen = Math.hypot(eyeStar[0], eyeStar[1], eyeStar[2]) || 1;
  const eyeDir: Vector3 = [eyeStar[0] / eyeLen, eyeStar[1] / eyeLen, eyeStar[2] / eyeLen];
  const hours = coronaHours(moment);
  const starSeed = (sphere.star!.seed >>> 0) % 4096;
  const spic = Math.min(Math.max(10 ** (4.44 - Math.log10(100 * sphere.star!.gravity)) * sphere.temperatureK / 5772, 0.05), 50);
  const halfDiag = (0.5 * Math.hypot(width, height)) / focalPx;
  const wideHalf = (0.5 * width) / focalPx;
  const highHalf = (0.5 * height) / focalPx;

  const layers: ThreadLayer[] = [];

  const viewTag = [
    Math.round(eyeStar[0] * 20), Math.round(eyeStar[1] * 20), Math.round(eyeStar[2] * 20),
    Math.round(aheadStar[0] * 20), Math.round(aheadStar[1] * 20), Math.round(aheadStar[2] * 20),
    Math.round(wideHalf * 100), Math.round(hours * 10),
  ].join(',');

  const fibCurves = getCached(`ha:fib:${starSeed}:${viewTag}`, () => fibrils(
    {
      mm: now.laws.mm,
      spic,
      seed: starSeed,
      super: now.laws.super,
      hours,
      net: now.laws.qnet,
      field: { m: now.m, rss: SOURCE, poles: now.poles },
    },
    { eye: eyeStar, ahead: aheadStar, right: rightStar, up: upStar, half: halfDiag, wide: wideHalf, high: highHalf },
    seededDraw(starSeed ^ 9201),
    0.38,
    16,
    90000,
  ));
  if (fibCurves) {
    const padded = padSixToEight(fibCurves);
    if (padded) layers.push({ sets: [padded], limbMod: false });
  }

  const spicCurves = getCached(`ha:spic:${starSeed}:${viewTag}`, () => spicules(
    { mm: now.laws.mm, spic, seed: starSeed, super: now.laws.super, hours },
    { eye: eyeStar, ahead: aheadStar, right: rightStar, half: halfDiag },
    seededDraw(starSeed ^ 7901),
    0.17,
    14,
  ));
  if (spicCurves) {
    const padded = padSixToEight(spicCurves);
    if (padded) layers.push({ sets: [padded], limbMod: true });
  }

  const cosCone = Math.cos(Math.min(Math.PI * 0.49, halfDiag + 0.35));
  const allProms = prominences(sphere, moment)
    .map((p, index) => {
      const dotEye = p.mid[0] * eyeDir[0] + p.mid[1] * eyeDir[1] + p.mid[2] * eyeDir[2];
      const cosMin = Math.max(-0.22, 1 / Math.max(eyeLen, 1.02) - 0.35);
      const dx = p.mid[0] - eyeStar[0];
      const dy = p.mid[1] - eyeStar[1];
      const dz = p.mid[2] - eyeStar[2];
      const dist2 = dx * dx + dy * dy + dz * dz;
      const aheadCos = (dx * aheadStar[0] + dy * aheadStar[1] + dz * aheadStar[2]) / Math.sqrt(Math.max(dist2, 1e-12));
      return { p, index, dist2, nearLimb: Math.abs(dotEye - 1 / Math.max(eyeLen, 1.02)), visible: dotEye > cosMin && aheadCos >= cosCone };
    })
    .filter(item => item.visible)
    .sort((a, b) => a.nearLimb - b.nearLimb)
    .slice(0, 3)
    .sort((a, b) => b.dist2 - a.dist2);

  for (const { p, index } of allProms) {
    const lengthMm = Math.max(60, p.long * now.laws.mm);
    const heightMm = Math.max(24, p.high * now.laws.mm);
    const thickMm = Math.max(1.8, p.wide * now.laws.mm * 0.45);
    const sheet = getCached(`ha:prom:${starSeed}:${p.seed}:${Math.round(hours * 4)}`, () => curtain(
      { mm: now.laws.mm, hours },
      { mid: p.mid, along: p.ax, length: lengthMm, height: heightMm, thick: thickMm, threads: 6500, points: 56, depth: 1.15, feet: 5 },
      seededDraw((starSeed ^ (91 * (index + 1)) ^ p.seed) >>> 0),
    ));
    if (sheet) {
      const slices = splitCurtainLayers(sheet, eyeStar, 5);
      for (const slice of slices) layers.push({ sets: [slice], limbMod: false });
    }
  }

  if (!layers.length) return undefined;
  const rows = new Float32Array(4 * ThreadRows.rows);
  ThreadRows.writeSome({
    right: { ...xyz(rightStar), focal: focalPx },
    up: { ...xyz(upStar), points: 16 },
    ahead: { ...xyz(aheadStar), hot: 0 },
    eye: xyz(eyeStar),
    size: { width, height, blur: 0.72 },
  }, rows);
  return {
    viewRows: rows,
    sets: [],
    layers,
    overEye: { eye: eyeStar, right: rightStar, up: upStar, ahead: aheadStar, focal: focalPx },
    scalePow2: 0,
    kind: 'halpha',
  };
}

export function packEuvThreadPass(
  sphere: Sphere,
  now: SunNow,
  moment: Moment,
  eyeRadiiCam: Vector3,
  view: (v: readonly number[]) => Vector3,
  bands: Bands,
  width: number,
  height: number,
  focalPx: number,
  buildThreads: (ask: ThreadAsk) => Float32Array<ArrayBuffer> = ask => makeThreads(ask).points as Float32Array<ArrayBuffer>,
): ThreadPassData | undefined {
  const own = ownFromView(sphere.star!.axes, view);
  const eyeStar = own([-eyeRadiiCam[0], -eyeRadiiCam[1], -eyeRadiiCam[2]]);
  const away = Math.hypot(eyeStar[0], eyeStar[1], eyeStar[2]);
  const asks = threadAsks(sphere, now, coronaHours(moment), eyeStar, away < 3.5);
  if (!asks.length) return undefined;
  const sets: ThreadSet[] = [];
  for (const ask of asks) {
    const points = buildThreads(ask);
    if (points.length >= 8 * POINTS) sets.push({ points, perCurve: POINTS });
  }
  if (!sets.length) return undefined;
  const rows = new Float32Array(4 * ThreadRows.rows);
  ThreadRows.writeSome({
    right: { ...xyz(own([1, 0, 0])), focal: focalPx },
    up: { ...xyz(own([0, 1, 0])), points: POINTS },
    ahead: { ...xyz(own([0, 0, -1])), hot: 1 },
    eye: xyz(eyeStar),
    size: { width, height, blur: 0.72 },
  }, rows);
  const families = familyLight(bands);
  for (let i = 0; i < 5; i++) {
    const f = families[i]!;
    rows.set([f[0], f[1], f[2], 0], ThreadRows.float('line') + 4 * i);
  }
  return { viewRows: rows, sets, scalePow2: 0, kind: 'euv' };
}

export function packCmeThreadPass(
  sphere: Sphere,
  eruptions: readonly Eruption[],
  eyeRadiiCam: Vector3,
  view: (v: readonly number[]) => Vector3,
  width: number,
  height: number,
  focalPx: number,
): ThreadPassData | undefined {
  if (!eruptions.length) return undefined;
  const own = ownFromView(sphere.star!.axes, view);
  const eyeStar = own([-eyeRadiiCam[0], -eyeRadiiCam[1], -eyeRadiiCam[2]]);
  const sets = eruptions.slice(0, 2).map(eruption => ({
    points: ropeThreads(eruption, eyeStar),
    perCurve: POINTS,
  }));
  const rows = new Float32Array(4 * ThreadRows.rows);
  ThreadRows.writeSome({
    right: { ...xyz(own([1, 0, 0])), focal: focalPx },
    up: { ...xyz(own([0, 1, 0])), points: POINTS },
    ahead: { ...xyz(own([0, 0, -1])), hot: 0 },
    eye: xyz(eyeStar),
    size: { width, height, blur: 0.72 },
  }, rows);
  return { viewRows: rows, sets, scalePow2: 0, kind: 'cme' };
}

export function packPetrovaThreadPass(
  sphere: Sphere,
  now: SunNow,
  starLife: StarLifeTrait,
  moment: Moment,
  eyeRadiiCam: Vector3,
  view: (v: readonly number[]) => Vector3,
  bands: Bands,
  width: number,
  height: number,
  focalPx: number,
  buildArc: (ask: ArcAsk) => ArcMade | undefined = ask => makeArc(ask),
): ThreadPassData | undefined {
  if (!(starLife.petrovaPowerW > 0 && starLife.outboundCellsPerS > 0 && starLife.quarryOrbitAu)) return undefined;
  const grouped = fewer(now.poles);
  const poles: [number, number, number, number][] = [];
  for (let i = 0; i + 3 < grouped.length; i += 4) {
    poles.push([grouped[i]!, grouped[i + 1]!, grouped[i + 2]!, grouped[i + 3]!]);
  }
  const ask: ArcAsk = {
    field: {
      m: now.m,
      rss: SOURCE,
      poles,
      twists: [],
    },
    radiusM: sphere.radiusM,
    seed: (starLife.patternSeed || 1) >>> 0,
    strands: 1200,
    planet: starLife.quarryAngleRad ?? -0.55,
    au: starLife.quarryOrbitAu,
    planetM: 6.052e6,
    yearDays: Math.max(10, 365.25 * (starLife.quarryOrbitAu ** 1.5)),
    out: starLife.outboundCellsPerS,
    back: starLife.inboundCellsPerS,
    flight: Math.max(starLife.flightDurationS, 3600),
    powerOut: starLife.petrovaPowerOutW,
    powerBack: starLife.petrovaPowerBackW,
  };
  const made = buildArc(ask);
  if (!made) return undefined;

  const lineUm = ASTROPHAGE_CELL.driveLineWavelengthM * 1e6;
  const lineHalfUm = Math.max(0.25, lineUm * ASTROPHAGE_CELL.driveLineWidthRatio * 0.5);
  const z1 = 1 + bands.z;
  const bandLineScale: [number, number, number] = [0, 0, 0];
  for (let c = 0; c < 3; c++) {
    let wSum = 0;
    let inLine = 0;
    for (const [um, w] of bands.channels[c]!) {
      wSum += w;
      if (Math.abs(um / z1 - lineUm) <= lineHalfUm) inLine += w;
    }
    if (inLine > 0 && wSum > 0) {
      const widthRatio = bands.widths?.[c] ?? Math.max(ASTROPHAGE_CELL.driveLineWidthRatio, 0.5 / lineUm);
      const dNu = (lightSpeedMS / (lineUm * 1e-6)) * widthRatio;
      bandLineScale[c] = (inLine / wSum) / (dNu * W_M2_HZ_PER_NMGY * z1 * z1 * z1);
    }
  }

  const strandCount = made.strands.length / 4;
  const elapsedDays = (seconds(moment) / 86400) % 1000;
  const pts = new Float32Array(made.points.length);
  for (let s = 0; s < strandCount; s++) {
    const p0 = made.strands[4 * s]!;
    const p1 = made.strands[4 * s + 1]!;
    const p2 = made.strands[4 * s + 2]!;
    const isOut = made.strands[4 * s + 3]! > 0.5;
    const shine = isOut ? made.shine[0]! : made.shine[1]!;
    for (let j = 0; j < ARC_POINTS; j++) {
      const o = (s * ARC_POINTS + j) * 8;
      const lump = lumpAt(WAY[j * KEPT]!, isOut, ask.flight, elapsedDays, [p0, p1, p2]);
      pts[o] = made.points[o]!;
      pts[o + 1] = made.points[o + 1]!;
      pts[o + 2] = made.points[o + 2]!;
      pts[o + 3] = made.points[o + 3]!;
      pts[o + 4] = made.points[o + 4]! * shine;
      pts[o + 5] = made.points[o + 5]! * shine;
      pts[o + 6] = made.points[o + 6]! * shine;
      pts[o + 7] = made.points[o + 7]! * lump;
    }
  }

  const own = ownFromView(sphere.star!.axes, view);
  const eyeStar = own([-eyeRadiiCam[0], -eyeRadiiCam[1], -eyeRadiiCam[2]]);
  const rows = new Float32Array(4 * ThreadRows.rows);
  ThreadRows.writeSome({
    right: { ...xyz(own([1, 0, 0])), focal: focalPx },
    up: { ...xyz(own([0, 1, 0])), points: ARC_POINTS },
    ahead: { ...xyz(own([0, 0, -1])), hot: 4 },
    eye: xyz(eyeStar),
    size: { width, height, blur: 0.72 },
  }, rows);
  rows.set([bandLineScale[0], bandLineScale[1], bandLineScale[2], 0], ThreadRows.float('line'));
  return {
    viewRows: rows,
    sets: [{ points: pts, perCurve: ARC_POINTS }],
    scalePow2: 0,
    kind: 'petrova',
  };
}

export function packNovaThreadPass(
  shell: ShellLook,
  eyeMInCam: Vector3,
  view: (v: readonly number[]) => Vector3,
  bands: Bands,
  width: number,
  height: number,
  focalPx: number,
  made: ShellMade = makeShell({ seed: shell.seed, density: 1 }),
): ThreadPassData {
  const radiusM = shellRadius(shell);
  const own = ownFromView(shell.axes, view);
  const eyeShell = own([-eyeMInCam[0] / radiusM, -eyeMInCam[1] / radiusM, -eyeMInCam[2] / radiusM]);
  // source: cloud/compact-look-4 web.py nova_shell flux normalization to nMgy/sr
  const column = shell.power / (4 * Math.PI * radiusM * radiusM) / (lightSpeedMS / 0.6563e-6 * 0.14) / 3.631e-32;
  const scalePow2 = Math.max(1, Math.round(Math.log2(Math.max(column, 1e-30))));
  const gain = column / (2 ** scalePow2);
  const red = lineShare(bands, NEBULA_RED);
  const green = lineShare(bands, OXYGEN);
  const rows = new Float32Array(4 * ThreadRows.rows);
  ThreadRows.writeSome({
    right: { ...xyz(own([1, 0, 0])), focal: focalPx },
    up: { ...xyz(own([0, 1, 0])), points: ALONG },
    ahead: { ...xyz(own([0, 0, -1])), hot: 3 },
    eye: xyz(eyeShell),
    size: { width, height, blur: 0.72 },
  }, rows);
  rows.set([red[0] * gain, red[1] * gain, red[2] * gain, 0, green[0] * gain, green[1] * gain, green[2] * gain, 0], ThreadRows.float('line'));
  return {
    viewRows: rows,
    sets: [
      { points: made.threads, perCurve: ALONG },
      { points: made.dots, perCurve: 2 },
    ],
    scalePow2,
    kind: 'nova',
  };
}

export function packPulsarWebThreadPass(
  trait: PulsarWebTrait,
  axes: readonly number[],
  eyeMInCam: Vector3,
  view: (v: readonly number[]) => Vector3,
  bands: Bands,
  width: number,
  height: number,
  focalPx: number,
  made: PulsarWebThreadsMade = makePulsarWebThreads({ seed: trait.seed, stretch: trait.stretch }),
  logShift = 0,
): ThreadPassData | undefined {
  const { low, high } = pulsarWebLineBrightnessNmgy(trait, bands, 0.85, logShift);
  const peak = Math.max(low[0], low[1], low[2], high[0], high[1], high[2]);
  if (!(peak > 0)) return undefined;
  const radiusM = trait.radiusPc * parsecM;
  const own = ownFromView(axes, view);
  const eyeWeb = own([-eyeMInCam[0] / radiusM, -eyeMInCam[1] / radiusM, -eyeMInCam[2] / radiusM]);
  const scalePow2 = Math.max(1, Math.round(Math.log2(Math.max(peak, 1e-30))));
  const inv = 1 / (2 ** scalePow2);
  const rows = new Float32Array(4 * ThreadRows.rows);
  ThreadRows.writeSome({
    right: { ...xyz(own([1, 0, 0])), focal: focalPx },
    up: { ...xyz(own([0, 1, 0])), points: WEB_ALONG },
    ahead: { ...xyz(own([0, 0, -1])), hot: 3 },
    eye: xyz(eyeWeb),
    size: { width, height, blur: 0.72 },
  }, rows);
  rows.set(
    [low[0] * inv, low[1] * inv, low[2] * inv, 0, high[0] * inv, high[1] * inv, high[2] * inv, 0],
    ThreadRows.float('line'),
  );
  return {
    viewRows: rows,
    sets: [{ points: made.threads, perCurve: WEB_ALONG }],
    scalePow2,
    kind: 'pulsar-web',
  };
}
