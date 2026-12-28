import { rbAround, rbBlast, rbBlend, rbColumn, rbDensity, rbLayer, rbStepsR, rbTarget, rbWeight } from '../remnant/front.twin';
import { balmerHalpha, blastSpeed, blastRadius } from '../remnant/laws';
import { shockLines } from '../remnant/shock';

export type Vector3 = [number, number, number];
export interface Surroundings {
  slope?: { dir: Vector3; perPc: number };
  cloud?: { at: Vector3; radius: number; ln: number };
  cavity?: { at: Vector3; radius: number; axis: Vector3; long: number; depth: number; wall: number; thick: number };
  neighbour?: { at: Vector3; radius: number };
  lopsided?: Vector3;
  jets?: { axis: Vector3; ln: number };
  layer: { z: number; height: number };
  grain: number;
}
const { exp, log10, sqrt, min, max, cos, sin, PI } = Math;
const dot = (a: Vector3, b: Vector3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const clamp = (x: number, a: number, b: number) => min(b, max(a, x));
const step = (a: number, b: number, x: number) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
function vectors(e: Surroundings, density: number, pacePc: number) {
  const origin = [0, 0, 0], cavity = e.cavity;
  const row = (a: Vector3 | undefined, w: number) => [...(a ?? origin), w];
  return [
    row(e.slope?.dir, e.slope?.perPc ?? 0), row(e.cloud?.at, e.cloud?.radius ?? 0),
    [e.cloud?.ln ?? 0, cavity?.depth ?? 0, cavity?.wall ?? 0, cavity?.thick ?? 0.1],
    row(cavity?.at, cavity?.radius ?? 0), row(cavity?.axis, cavity?.long ?? 1),
    row(e.neighbour?.at, e.neighbour?.radius ?? 0), row(e.lopsided, e.jets?.ln ?? 0),
    row(e.jets?.axis, e.grain), [e.layer.z, e.layer.height, density, pacePc],
  ];
}
export function aroundRows(e: Surroundings, density: number, pacePc: number) {
  return vectors(e, density, pacePc).flat();
}
export const lnAround = (e: Surroundings, positionPc: Vector3) => rbAround(positionPc, vectors(e, 0, 0));
export const lnBlast = (e: Surroundings, direction: Vector3) => rbBlast(direction, vectors(e, 0, 0));

function layerContrast({ layer }: Surroundings) {
  const origin = rbLayer(layer.z, layer.height);
  return (z: number) => rbLayer(layer.z + z, layer.height) - origin;
}
const sphere = (n: number): Vector3[] => Array.from({ length: n }, (_, i) => { const z = 1 - (2 * i + 1) / n, a = 2.39996323 * i, r = sqrt(1 - z * z); return [r * cos(a), r * sin(a), z]; });
export const SECTORS = sphere(128), FEW = sphere(40);

export interface Front { radius: number; speed: number; r: Float64Array; ln: Float64Array; v: Float64Array; column: Float64Array }
export function carryFront(e: Surroundings, t: number, n: number, E: number, M: number, dirs = SECTORS): Front {
  const rows = vectors(e, n, 0);
  const k = dirs.length, r = new Float64Array(k), v = new Float64Array(k), ln = new Float64Array(k), col = new Float64Array(k), cool = new Float64Array(k), f = dirs.map(d => exp(rbBlast(d, rows)));
  const mean = f.reduce((s, x) => s + x, 0) / k, free = 1.0227e-3 * sqrt(10 * E * 1e51 / (3 * M * 1.989e33)) / 1e5;   // pc per kyr
  const weights = f.map(x => sqrt(x / mean)), contrast = layerContrast(e);
  const p: Vector3 = [0, 0, 0];
  r.fill(max(1e-3, free * min(t, 0.02)));
  for (let i = 0; i < k; i++) col[i] = r[i]! / 3;
  let now = min(t, 0.02);
  while (now < t) {
    let V = 0, lost = 0;
    for (let i = 0; i < k; i++) { V += r[i]! ** 3; if (cool[i]) lost += 1 / k; }
    const R = Math.cbrt(V / k), push = 22.36 * sqrt(E * (1 - 0.7 * lost) / n) * R ** -1.5;
    let top = 1e-9;
    for (let i = 0; i < k; i++) {
      const d = dirs[i]!, distance = r[i]!;
      p[0] = d[0] * distance; p[1] = d[1] * distance; p[2] = d[2] * distance;
      ln[i] = clamp(rbAround(p, rows) + contrast(p[2]), -6, 7);
      const q = weights[i]!, a = push * q * exp(-0.5 * ln[i]!), b = free * q;
      v[i] = a * b / sqrt(a * a + b * b) * (cool[i] ? cool[i]! / r[i]! : 1);
      top = max(top, v[i]! / r[i]!);
    }
    const dt = min(t - now, (k > 64 ? 0.04 : 0.08) / top);
    for (let i = 0; i < k; i++) {
      const dr = v[i]! * dt, a = r[i]! / (r[i]! + dr);
      col[i] = col[i]! * a * a + exp(ln[i]!) * dr; r[i]! += dr;
      if (!cool[i] && cooled(col[i]! * n, v[i]! * 977.8) > 0) cool[i] = r[i]!;
    }
    now += dt;
  }
  const avg = (x: Float64Array) => x.reduce((s, y) => s + y, 0) / k;
  return { radius: avg(r), speed: avg(v) * 977.8, r, ln, v: v.map(x => x * 977.8), column: col };
}
/** log10 of swept column (pc x cm^-3) over what a shock of v km/s needs to cool; 0 where a shell forms in even gas. */
export const cooled = (column: number, v: number) => log10(max(column, 1e-6)) + 0.39 - 4.2 * log10(max(v / 100, 0.05));

/**
 * The build's own front, without clumps: pace of every step (pc for a front in the plain gas) that keeps the mean radius
 * on R 4^(s/steps - 1), and the state it ends in.
 */
export function paces(e: Surroundings, R: number, steps: number, stretch = 0, axis: Vector3 = [0, 0, 1], dirs = SECTORS) {
  const k = dirs.length, r = new Float64Array(k).fill(R / 4), v = new Float64Array(k).fill(1), ln = new Float64Array(k), col = new Float64Array(k).fill(R / 12), out: number[] = [];
  const contrast = layerContrast(e);
  const rows = vectors(e, 0, 0);
  const alignment = dirs.map(d => dot(d, axis));
  const blast = dirs.map(d => rbBlast(d, rows));
  const density = new Float64Array(k), eq = new Float64Array(k), next = new Float64Array(k), p: Vector3 = [0, 0, 0];
  for (let s = 0; s < steps; s++) {
    const want = rbStepsR(R, steps, s + 1);
    let radii = 0, speeds = 0;
    for (let i = 0; i < k; i++) {
      const d = dirs[i]!, distance = r[i]!;
      radii += distance; speeds += v[i]!;
      p[0] = d[0] * distance; p[1] = d[1] * distance; p[2] = d[2] * distance;
      density[i] = rbDensity(contrast(p[2]), rbAround(p, rows));
      eq[i] = rbTarget(blast[i]!, density[i]!, stretch, alignment[i]!);
    }
    const advance = want - radii / k;
    let pace = advance / (speeds / k);
    for (let q = 0; q < 2; q++) {
      speeds = 0;
      for (let i = 0; i < k; i++) {
        const x = v[i]!;
        next[i] = rbBlend(x, eq[i]!, rbWeight(s, pace, x, r[i]!));
        speeds += next[i]!;
      }
      pace = max(1e-6, advance / (speeds / k));
    }
    for (let i = 0; i < k; i++) {
      const w = rbWeight(s, pace, v[i]!, r[i]!);
      const g = density[i]!, dr = next[i]! * pace;
      ln[i] = rbBlend(ln[i]!, g, w);
      col[i] = rbColumn(s, col[i]!, v[i]!, next[i]!, r[i]!, dr, g);
      r[i]! += dr;
    }
    v.set(next); out.push(pace);
  }
  return { paces: out, r, v, ln, column: col };
}

/**
 * H-alpha, [O III] 5007, [N II] pair, [S II] pair with [O I], erg/s, and the share of directions that have cooled,
 * for a front of mean speed V in gas n. nitrogen: over the shock table's own.
 */
export function sectorLight(e: Surroundings, R: number, V: number, n: number, soft: number, steps = 32, dirs = SECTORS, nitrogen = 1) {
  const s = paces(e, R, steps, 0, [0, 0, 1], dirs), mean = s.v.reduce((a, x) => a + x, 0) / dirs.length, area = 4 * PI * 3.0857e18 ** 2;
  let ha = 0, o3 = 0, n2 = 0, s2 = 0, share = 0, fast = 0;
  for (const [z, w] of [[-1.732, 1 / 6], [0, 2 / 3], [1.732, 1 / 6]] as const) for (let i = 0; i < dirs.length; i++) {
    const g = min(6, s.ln[i]! + 1.1 * soft * z), v = V / mean * s.v[i]! * exp(-0.55 * soft * z), v7 = v / 100, N = n * exp(g), a = w / dirs.length * area * s.r[i]! ** 2;
    const x = cooled(n * s.column[i]! * exp(1.1 * soft * z), v), hb = 7.44e-6 * v7 ** 2.41 * N * step(0.5, 0.75, v7), k = shockLines(v, x);   // source: ESTIMATE, cutoff
    ha += a * hb * k.ha; o3 += a * hb * k.o3; n2 += a * hb * nitrogen * k.n2; s2 += a * hb * k.s2;
    fast += a * balmerHalpha(v, 0.15 * N) * step(1.5, 2.5, v7);
    share += w / dirs.length * step(-0.1, 0.4, x) * step(0.4, 0.7, v7);
  }
  return { ha: ha + fast, o3, n2, s2, fast, share };
}
export const evenGas = (t: number, n: number, E = 1, M = 1.4) => ({ radius: blastRadius(t, n, E, M), speed: blastSpeed(t, n, E, M) });
