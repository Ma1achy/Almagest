import common from './paint/shaders/common.wgsl?raw';
import srgbWgsl from '../shaders/srgb.wgsl?raw';
import cellsWgsl from './paint/shaders/cells.wgsl?raw';
import marksWgsl from './paint/shaders/marks.wgsl?raw';
import pageWgsl from './paint/shaders/page.wgsl?raw';
import { cameraEye, cameraFocalPx, cameraFrame, cameraRotationMatrix, type CameraState } from '../camera/flight/state';
import { resolveWgslModule } from '../gpu/wgsl-modules';
import type { DrawnScene, Strand } from './placement/anchors';
import { cellOf, penOf } from './draw';
import { dryFor } from './marks/dry';
import { Hand, type HandData } from './placement/grow';
import type { PageAsk } from './lines/page/index';
import { linesOf } from './marks/ribbon';
import { unitOf } from './marks/paths';
import { MODES } from './marks/paper';
import type { DrawnObs } from '../../../makers/cosmos/galaxy/obs';

export type DrawnSettings = DrawnObs<PageAsk>;
export const DRAWN = { pen: 1, own: .35, wobble: 1, anchors: 160000, layers: 256, stars: 160 } as const;
export const drawnShader = (file: 'cells' | 'marks' | 'page') => resolveWgslModule(
  `engine/render/drawn/paint/shaders/${file}.wgsl`,
  {
    'engine/render/shaders/srgb.wgsl': srgbWgsl,
    'engine/render/drawn/paint/shaders/common.wgsl': common,
    'engine/render/drawn/paint/shaders/cells.wgsl': cellsWgsl,
    'engine/render/drawn/paint/shaders/marks.wgsl': marksWgsl,
    'engine/render/drawn/paint/shaders/page.wgsl': pageWgsl,
  }
);
export const NEAR = 6;
export const FLOATS = 48 + 60;

export function drawnUniform(camera: CameraState, s: DrawnSettings, w: number, h: number, anchors: number, rows: number, paper: number): Float32Array<ArrayBuffer> {
  const out = new Float32Array(FLOATS),
    r = cameraRotationMatrix(camera),
    f = cameraFrame(camera),
    eye = cameraEye(camera),
    m = MODES[s.mode],
    dry = dryFor(s.mode),
    dpr = Math.max(1, h / 1000),
    pen = (s.pen ?? DRAWN.pen) * penOf(h),
    cell = cellOf(penOf(h));
  out.set([r[0]!, r[1]!, r[2]!, .5 * w, r[3]!, r[4]!, r[5]!, .5 * h, r[6]!, r[7]!, r[8]!, f.shift, ...f.origin, cameraFocalPx(camera)]); out.set([w, h, cell, pen], 16);
  new Uint32Array(out.buffer).set(
    [
      Math.ceil(w / cell) + 1,
      Math.ceil(h / cell) + 1,
      anchors,
      Number(s.colour ?? m.colour) + 2 * Number(linesOf(s.mode, s.lines) === 'scans') + 4 * Number(s.dots === 'first') + 8 * Number(!!s.slip)
    ],
    20
  );
  out.set(
    [
      Math.max(.5, Math.hypot(...eye)),
      s.own ?? (s.dots === 'first' ? 1 : DRAWN.own),
      camera.nearClip ?? .012,
      rows,
      ...m.ink,
      dry?.tooth ?? 0,
      ...m.field,
      Number(m.blend === 'soft-light'),
      m.grain,
      m.vignette,
      paper / (512 * dpr),
      s.wobble ?? DRAWN.wobble,
      dry?.most ?? 1,
      dry?.dust ?? 0,
      (dry?.rub ?? 0) * penOf(h),
      dry?.soft ?? 1,
      dry?.press ?? 1,
      Math.min(w, h) / 560 * (s.pen ?? DRAWN.pen),
      s.mode === 'pencil' ? 2 : 1,
      unitOf(w, h, s.pen)
    ],
    24
  );
  m.inks.forEach((c, i) => out.set(c, 48 + 4 * i));
  return out;
}

export function lineRows(scene: DrawnScene, hand: Hand, scale: number): Float32Array<ArrayBuffer> {
  const out: number[] = [];
  for (const s of scene.strands) { const n = s.at.length / 3,
    at = (i: number) => { const j = 3 * Math.min(n - 1, Math.max(0, i)); return [s.at[j]!, s.at[j + 1]!, s.at[j + 2]!]; },
    flat: number[] = [0, 0];
  let run = 0;
  for (let i = 1; i < n; i++) { const a = at(i - 1), b = at(i); run += scale * Math.hypot(a[0]! - b[0]!, a[1]! - b[1]!, a[2]! - b[2]!); flat.push(run, 0); }
    const h = hand.stroke(flat, 2.2 * s.weight, s.id),
      wide = 2.2 * s.weight;
    for (let i = 0; i + 1 < n; i++) out.push(
      ...at(i),
      h.w[i]! / wide,
      ...at(i + 1),
      h.w[i + 1]! / wide,
      ...at(i - 1),
      s.order,
      ...at(i + 2),
      s.weight,
      h.y[i]! / wide,
      h.y[i + 1]! / wide,
      1,
      0,
      0,
      0,
      0,
      0
    ); }
  return Float32Array.from(out);
}
export function sideRows(list: Strand[]): Float32Array<ArrayBuffer> {
  const n = list.reduce((s, b) => s + b.at.length / 3 - 1, 0), out = new Float32Array(new ArrayBuffer(96 * n)), u = new Uint32Array(out.buffer); let o = 0;
  for (const s of list) {
    const m = s.at.length / 3,
      at = (i: number) => { const j = 3 * Math.min(m - 1, Math.max(0, i)); return s.at.subarray(j, j + 3); },
      wide = (i: number) => .72 + .28 * Math.min(1, 8 * Math.min(i, m - 1 - i) / (m - 1));
    for (let i = 0; i + 1 < m; i++) {
      out.set([...at(i), wide(i), ...at(i + 1), wide(i + 1), ...at(i - 1), s.order, ...at(i + 2), s.weight, i / (m - 1), (i + 1) / (m - 1), 0, s.lane ? .34 : .42, ...at(m >> 1), Number(s.lane)], o);
      u[o + 18] = s.id;
      o += 24;
    }
  }
  return out;
}
export function blotRows(data: HandData, fill: number[]): Float32Array<ArrayBuffer> {
  const d = [...data.dots].sort((a, b) => a.size - b.size), n = Math.max(d.length, fill.length), out = new Float32Array(16 * n + 12);
  for (let i = 0; i < n; i++) { const r = d[Math.min(i, d.length - 1)]!; out.set([...r.waves.flat(), r.mean, 0, r.size, fill[i] ?? 1], 16 * i); }
  for (let i = 0; i < 12; i++) out[16 * n + i] = d.reduce((s, r) => s + r.waves[i >> 1]![i & 1]!, 0) / d.length;
  return out;
}

export function halfToFloat(h: number): number {
  const s = h & 0x8000 ? -1 : 1, e = h >> 10 & 31, m = h & 1023;
  return e === 0 ? s * m * 2 ** -24 : e === 31 ? m ? NaN : s * Infinity : s * (1 + m / 1024) * 2 ** (e - 15);
}
