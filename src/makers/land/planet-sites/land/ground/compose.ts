import { direction, nodeAt, texelM } from '../../../../../core/math/geometry/cube';
import { broaden } from '../../made/placed';
import { showsStrewn, strew } from '../../made/strewn';
import type { LivingSheet } from '../../living/ground/relief';
import type { Sheet, World } from './relief';
import { passageFloor } from './bore';
import { weatherSurface } from './skin';
import { editM } from './edits';

export function compose(w: World, face: number, level: number, s: Sheet): Sheet {
  const { x0, y0, nx, ny } = s;
  const at = (i: number) => direction(face, nodeAt(level, x0 + i % nx), nodeAt(level, y0 + Math.floor(i / nx)));
  if (w.skins?.length) weatherSurface(w.skins, w.radiusM, texelM(w.radiusM, level), s, at, w.traces);
  if (w.strewn && showsStrewn(w.radiusM, level)) strew(w.strewn, w.seed, w.radiusM, nx * ny, at, s.h);
  if (w.placed) broaden(w.place!, w.placed.lie, w.placed.level, w.radiusM, nx * ny, at, s.h, (s as Partial<LivingSheet>).water);
  if (w.edits?.length || w.changeM) {
    for (let i = 0; i < nx * ny; i++) {
      const d = at(i);
      let deltaM = 0;
      if (w.changeM) deltaM = w.changeM(d);
      else if (w.edits) for (const tile of w.edits) deltaM += editM(tile, d);
      s.h[i]! += deltaM;
    }
  }
  if (w.passages) for (const passage of w.passages) {
    const floor = passageFloor(passage, w.radiusM, texelM(w.radiusM, level));
    for (let i = 0; i < nx * ny; i++) s.h[i] = floor(at(i), s.h[i]!);
  }
  return s;
}
