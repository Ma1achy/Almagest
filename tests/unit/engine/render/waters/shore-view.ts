import { add, cross, dot, len, scale, sub, unit, type Vector3 } from '../../../../../src/core/math/vec';
import { childFrame, PC_PER_KM, universeFrame } from '../../../../../src/core/physics/frames/coordinates';
import { FlatScene } from '../../../../../src/engine/render/debug-picture/scene';
import { FlatView } from '../../../../../src/engine/render/debug-picture/view';
import { visibleBands } from '../../../../../src/engine/render/matter/surface/answers';
import { channelsOf } from '../../../../../src/engine/render/picture/bands';
import { createSurfaceHitGrid, LightScene } from '../../../../../src/engine/render/picture/contract';
import { defaultViewRows } from '../../../../../src/engine/render/picture/pack';
import { seenKey, waterVolumes } from '../../../../../src/engine/render/waters/part';
import { shoreLevel } from '../../../../../src/makers/land/waters/shore/frame';
import { steps } from '../../../../../src/universe/time/clock';
import { valueOf } from '../../../names/value';
import { findWater } from './found';
import { coastOf, layPageSea, markWater, radiusM } from './page-sea';

const WIND_MS = 5, GROUND_M = 5000;
const coasts = new Map<string, ReturnType<typeof coastOf>>();

export interface ShoreView {
  readonly slope: number; readonly heightM: number; readonly periodS: number; readonly atS: number;
  readonly eyeM: readonly [out: number, along: number, high: number]; readonly aimDeg: readonly [fromOut: number, down: number];
  readonly focalPx: number; readonly width: number; readonly height: number; readonly offPx?: number; readonly stepPx?: number;
}

// source: OURS, an even beach that sinks by its slope away from the land, with the sea coming straight in, laid as the page lays it
export async function openShore({ slope, heightM, periodS, atS, eyeM, aimDeg, focalPx, width, height, offPx = 0, stepPx = 1 }: ShoreView) {
  const level = shoreLevel(radiusM), side = 2 ** level, named = [slope, heightM, periodS].join('/'), coast = coasts.get(named) ?? coastOf({ slope, heightM, periodS, windMS: WIND_MS, tile: { face: 0, level, i: side / 2 + 3, j: side / 2 + 5 } });
  coasts.clear();
  coasts.set(named, coast);
  const { middle, out, along, bedM } = coast, [outM, alongM, highM] = eyeM, [turn, sinks] = aimDeg.map(x => x * Math.PI / 180) as [number, number];
  const up = unit(add(middle, add(scale(out, outM / radiusM), scale(along, alongM / radiusM)))), eye = scale(up, radiusM + highM), ahead = add(scale(out, Math.cos(turn)), scale(along, Math.sin(turn))), level2 = unit(sub(ahead, scale(up, dot(ahead, up))));
  const forward = add(scale(level2, Math.cos(sinks)), scale(up, -Math.sin(sinks))), right = unit(cross(forward, up)), down = cross(forward, right);
  const picture = new LightScene({ width, height, focalPx }, visibleBands, valueOf(channelsOf(visibleBands))), hits = picture.surfaceHits = createSurfaceHitGrid(width, height), flat = new FlatScene();
  const body = flat.space(childFrame(universeFrame(), { id: 'water', kind: 'body', unitPc: PC_PER_KM / 1000 })), now = steps(atS);
  const triangles = await layPageSea(coast, { eye: scale(eye, 1e-3), axes: [right, down, scale(forward, -1)], focalPx, widthPx: width * stepPx, heightPx: height }, flat, body, now);
  valueOf(waterVolumes(flat, picture, { corners: 1, modes: 1, given: 1 }));
  const view = new FlatView(), high = eye.map(Math.fround), rise = new Float32Array(width * height);
  view.rows.next();
  const rows = view.rows.floats;
  rows.set(defaultViewRows(picture.view));
  for (const [at, row] of [[0, high], [4, eye.map((x, i) => x - high[i]!)], [8, right], [12, down], [16, scale(forward, -1)]] as const) rows.set(row, at);
  rows[3] = 2 / width; rows[7] = -2 / height; rows[11] = focalPx; rows[15] = 1; rows[19] = 0;
  const marks = markWater(triangles, { eye, right, down, forward, width, height, pxAcross: focalPx / stepPx, pxDown: focalPx, offPx: -offPx / stepPx });
  const overBed = (ray: Vector3, awayM: number) => { const at = add(eye, scale(ray, awayM)), far = len(at); return far - radiusM - bedM(scale(at, 1 / far)); };
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const ray = unit(add(forward, add(scale(right, ((x + 0.5 - width / 2) * stepPx + offPx) / focalPx), scale(down, (y + 0.5 - height / 2) / focalPx)))), n = y * width + x;
    rise[n] = dot(ray, up);
    let ground = 0;
    for (let last = 0, awayM = 0.05; awayM < GROUND_M && !ground; last = awayM, awayM *= 1.05) {
      if (overBed(ray, awayM) > 0) continue;
      let above = last, below = awayM;
      for (let k = 0; k < 24; k++) { const between = (above + below) / 2; if (overBed(ray, between) > 0) above = between; else below = between; }
      ground = below;
    }
    hits.data[20 * n] = ground;
    const mark = marks[n];
    if (!mark || ground && ground < mark.awayM) continue;
    hits.data[20 * n + 11] = mark.u;
    hits.data[20 * n + 15] = mark.v;
    hits.data[20 * n + 19] = -(mark.triangle + 1);
  }
  const sight = { eye: [...eye] as [number, number, number], camera: (p: Vector3): Vector3 => [dot(p, right), dot(p, down), dot(p, forward)] };
  return { rise, hits: hits.data, picture, sight, triangles: triangles.length, find(edit: (code: string) => string, turns?: Parameters<typeof findWater>[4]) {
    findWater(picture, view, edit, 1, turns);
    const seen = picture.customVolumes[0]!.kept!.find(({ key }) => key === seenKey(body))!.data;
    return Float32Array.from({ length: width * height }, (_, i) => seen[8 * i]!);
  }, words() { return new Uint32Array(Float32Array.from(picture.customVolumes[0]!.kept!.find(({ key }) => key === seenKey(body))!.data).buffer); } };
}
