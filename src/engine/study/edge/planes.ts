import data from './map.json';
import { DEPTH_PC, EDGE_LINES, EDGE_RADIO, edgeShape, WIDTH_PC } from '../edge-gas';
import type { ChannelSpec, StudyBuild } from '../types';

export const EDGE_GRID = { W: 752, planes: 32 } as const;
const WIDTHS = [.008, .007, .008, .18, 0, .27, .0128, .0129, .103, .29, .001];
// source: sheets_img.py
const SHOWN: Record<string, number> = { 'nb.sii': 6.5, 'nb.ha': .5, 'nb.oiii': 1.5, 'jwst.nircam.f187n': .8, 'jwst.nircam.f335m': .8, 'jwst.miri.f770w': 1.1, 'h2.line': .75 };
const RADIO: [name: string, um: number, shown: number][] = [
  ['CO 1-0', 2600.76, .85],
  ['CO 3-2', 866.96, .85],
  ['HCO+ 1-0', 3361.3, .8],
  ['Free-free', 29979, .9],
  ['[C II]', 157.74, .8],
  ['H I', 211061, .8]
];

export function edge(): StudyBuild {
  const { H } = edgeShape(EDGE_GRID.W), half = WIDTH_PC * H / EDGE_GRID.W / 2, own = new Float32Array(4 * 8), xs = .17 * WIDTH_PC, ys = .20 * WIDTH_PC * 9 / 16, ha = data.bands.indexOf('nb.ha');
  own.set([WIDTH_PC / 2, half, DEPTH_PC / 2, EDGE_GRID.planes, xs - WIDTH_PC / 2, ys - half, 0, 1]); data.kext.forEach((k, i) => { own[8 + i] = k * .921; });
  const bands: ChannelSpec[] = data.bands.map((name, b) => {
    if (name === 'sdss.r') return {
      name: 'Star',
      at: Array.from({ length: 50 }, (_, i) => { const um = .1 * 40 ** ((i + .5) / 50); return [um, .08 * (.55 / um) ** 3] as [number, number]; }),
      strength: 2e-4 };
    const narrow = name.startsWith('nb.'),
      broad = name.startsWith('sdss.'),
      over = broad ? data.level[b]! / data.level[ha]! * WIDTHS[b]! / WIDTHS[ha]! : narrow ? data.level[b]! / data.level[ha]! * SHOWN[name]! : name === 'jwst.nircam.f212n' ? 0 : SHOWN[name]!;
    const um = data.um[b]!, w = WIDTHS[b]!, at: [number, number][] = narrow ? name === 'nb.oiii' ? [[.5007, .749], [.4959, .251]] : name === 'nb.sii' ? [[.6716, .5], [.6731, .5]] : [[.6563, 1]]
      : name === 'h2.line' ? [[2.1218, 1]] : name === 'jwst.nircam.f187n' ? [[1.8756, 1]] : Array.from(
        { length: 24 },
        (_, i) => [um * Math.exp(w * ((i + .5) / 24 - .5)), 1 / 24] as [number, number]
      );
    return { name, at, strength: over };
  });
  const radio: ChannelSpec[] = RADIO.map(([name, um, shown]) => ({ name, at: [[um, 1]], strength: shown }));
  return {
    kind: 'edge',
    seed: 0,
    steps: 64,
    reach: Math.hypot(WIDTH_PC / 2, half, DEPTH_PC / 2),
    pcPerUnit: 1,
    brightness: 1e36,
    own,
    channels: [...bands, ...radio],
    view: [0, 0, 1],
    up: [0, -1, 0],
    right: [1, 0, 0],
    half,
    edge: true };
}

export function edgeTexels(p: { lines: Float32Array; radio: Float32Array; dust: Float32Array }, places: number): Uint32Array<ArrayBuffer> {
  const out = new Uint32Array(6 * places), v = new Float64Array(18), N = EDGE_LINES + EDGE_RADIO, mirror = data.level.map(x => 1 / x);
  for (let i = 0; i < places; i++) {
    for (let c = 0; c < EDGE_LINES; c++) v[c] = p.lines[i * EDGE_LINES + c]! * mirror[c]!;
    for (let c = 0; c < EDGE_RADIO; c++) v[EDGE_LINES + c] = p.radio[i * EDGE_RADIO + c]! * mirror[EDGE_LINES + c]!;
    v[N] = p.dust[i]!;
    for (let r = 0; r < 6; r++) out[r * places + i] = packRgb9e5(v[3 * r]!, v[3 * r + 1]!, v[3 * r + 2]!);
  }
  return out;
}
export function packRgb9e5(a: number, b: number, c: number): number {
  const top = Math.max(a, b, c); if (!(top > 0)) return 0;
  let e = Math.max(-16, Math.floor(Math.log2(top))) + 16, s = 2 ** (24 - e);
  if (Math.floor(top * s + .5) >= 512) { e++; s /= 2; }
  if (e > 31) { const m = (x: number) => Math.min(511, Math.floor(x / 128 + .5)); return (m(a) | m(b) << 9 | m(c) << 18 | 31 << 27) >>> 0; }
  return (Math.floor(a * s + .5) | Math.floor(b * s + .5) << 9 | Math.floor(c * s + .5) << 18 | e << 27) >>> 0;
}
