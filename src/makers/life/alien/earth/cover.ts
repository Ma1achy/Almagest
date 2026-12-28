import type { Metres } from '../../../../core/units';
import type { Stem } from '../living-ground/place';

type Crown = Pick<Stem, 'x' | 'y' | 'R' | 'bush'> & { S: Pick<Stem['S'], 'D'> };

export function stemCover(stems: readonly Crown[], lengthM: Metres) {
  const clearanceM = (stem: Crown) => (stem.bush ? stem.R * 0.9 : stem.S.D * 0.7) + 0.9 * lengthM + 0.2;
  const reachM = (stem: Crown) => stem.R + 6;
  const cellM = stems.reduce((width, stem) => Math.max(width, clearanceM(stem), reachM(stem)), 0);
  const rows = new Map<number, Map<number, Crown[]>>();
  for (const stem of stems) {
    const i = Math.floor(stem.x / cellM), j = Math.floor(stem.y / cellM);
    let row = rows.get(j);
    if (!row) rows.set(j, row = new Map());
    const cell = row.get(i);
    if (cell) cell.push(stem);
    else row.set(i, [stem]);
  }
  return (x: Metres, y: Metres): number | undefined => {
    if (!rows.size) return 0;
    const column = Math.floor(x / cellM), line = Math.floor(y / cellM);
    let cover = 0;
    for (let j = -1; j <= 1; j++) {
      const row = rows.get(line + j);
      if (!row) continue;
      for (let i = -1; i <= 1; i++) {
        const cell = row.get(column + i);
        if (!cell) continue;
        for (const stem of cell) {
          const distanceM = Math.hypot(stem.x - x, stem.y - y);
          if (distanceM < clearanceM(stem)) return undefined;
          if (distanceM < reachM(stem)) cover += 0.3;
        }
      }
    }
    return cover;
  };
}
