import { direction, nodeAt, texelM } from '../../../../../core/math/geometry/cube';
import { heightForms } from '../../../terrain/landforms/causes';
import type { HeightForm } from '../../../terrain/landforms/gives';
import { reliefAt } from '../../../terrain/landforms/erosion/profiles';
import { mix } from '../../../terrain/noise';
import { broaden, paint, paints, waterCode } from '../../made/placed';
import { COLOUR_M, showsStrewn, strew, strewnPaint } from '../../made/strewn';
import type { LivingSheet } from '../../living/ground/relief';
import type { Sheet, World } from './relief';
import { passageFloor, passageRange } from './bore';
import { weatherSurface } from './skin';
import { datumRadiusM } from './datum';
import { editM } from './edits';

export function compose(w: World, face: number, level: number, s: Sheet, heightOnly = false): Sheet {
  const { x0, y0, nx, ny } = s;
  const at = (i: number) => direction(face, nodeAt(level, x0 + i % nx), nodeAt(level, y0 + Math.floor(i / nx)));
  const measured: HeightForm[] = [];
  function setDepth(i: number, depthM: number) {
    const code = waterCode(depthM);
    if (s.skin) {
      s.skin.depthM[i] = depthM;
      s.skin.water[i] = code;
    }
    if (w.living) (s as LivingSheet).water[i] = code;
    if (s.paint) s.paint.water[i] = code;
    if (s.poolsM) s.poolsM[i] = depthM;
  }
  if (w.reliefSites?.length) {
    const texel = texelM(w.radiusM, level);
    for (let i = 0; i < nx * ny; i++) {
      s.h[i] = reliefAt(w.reliefSites, at(i), w.radiusM, texel, w.traces?.index === i ? measured : undefined, s.h[i]!, depthM => {
        const pools = s.poolsM ??= new Float32Array(nx * ny);
        pools[i] = Math.max(pools[i]!, depthM);
      });
    }
  }
  if (w.skins?.length) weatherSurface(w.skins, w.radiusM, texelM(w.radiusM, level), s, at, w.traces);
  if (measured.length) w.traces!.forms.push(...heightForms(measured));
  if (w.strewn && showsStrewn(w.radiusM, level)) strew(w.strewn, w.seed, w.radiusM, nx * ny, at, s.h);
  if (w.placed) broaden(w.place!, w.placed.lie, w.placed.level, w.radiusM, nx * ny, at, s.h, (s as Partial<LivingSheet>).water);
  const cellM = texelM(w.radiusM, level);
  if (w.placed && paints(w.place!, cellM)) {
    const layer = paint(w.place!, w.placed.lie, w.placed.level, w.radiusM, cellM, nx * ny, at, !!w.living, heightOnly);
    for (const [i, share] of layer.share.entries()) if (share > 0) s.h[i] = mix(s.h[i]!, layer.h[i]!, share);
    s.paint = layer;
  } else if (w.strewn && cellM < COLOUR_M[0]) {
    const n = nx * ny;
    const { colour, more, sent, way } = strewnPaint(w.strewn, w.seed, w.radiusM, cellM, n, at);
    const share = new Float32Array(n).fill(colour);
    for (let i = 0; i < n; i++) s.h[i]! += more[i]! * share[i]!;
    s.paint = { share, h: s.h, sent, way, water: new Float32Array(n) };
  }
  if (w.edits?.length || w.changeM) {
    for (let i = 0; i < nx * ny; i++) {
      const d = at(i);
      let deltaM = 0;
      if (w.changeM) deltaM = w.changeM(d);
      else if (w.edits) for (const tile of w.edits) deltaM += editM(tile, d);
      s.h[i]! += deltaM;
    }
  }
  if (s.poolsM) for (const [i, depthM] of s.poolsM.entries()) {
    if (depthM > 0) setDepth(i, depthM);
  }
  if (w.passages) for (const passage of w.passages) {
    const floor = passageFloor(passage, w.radiusM, cellM);
    const { stream } = passage;
    const surface = stream && passageRange(passage, cellM, stream.widthM / 2, stream.depthM);
    for (let i = 0; i < nx * ny; i++) {
      const d = at(i), uncutM = s.h[i]!;
      const bedM = floor(d, uncutM);
      s.h[i] = bedM;
      if (bedM === uncutM) continue;
      const rangeM = surface?.(d);
      const depthM = rangeM === undefined ? 0 : Math.max(0, rangeM - w.radiusM - bedM);
      setDepth(i, depthM);
    }
  }
  if (w.datum) {
    s.reliefM = s.h;
    s.h = new Float64Array(nx * ny);
    for (let i = 0; i < nx * ny; i++) {
      s.h[i] = s.reliefM[i]! + (datumRadiusM(w.datum, at(i)) - w.radiusM);
    }
  }
  return s;
}
