import { noteFault } from '../../../core/workers/spawn';
import { craftLevels } from '../../../engine/simulate/surface/level/craft';
import { worldKind } from '../../../engine/run/things/kind';
import type { Item } from '../../../makers/shared/records/things';
import { randF32 } from '../../../core/random/rng';
import { PIECE_ROW, pieceValues, type Piece } from '../../../makers/built/craft/pieces';
import { MATTER, ROOM_K, STUFF_ROW } from '../../../makers/built/craft/stuff';
import { phase, rate } from '../../../universe/time/clock';
import { going } from '../../../engine/simulate/ways/going';
import { MESHES, build, parts } from './form';
import { work, placedDrive, type Ship } from './work';

const cutsM = [1, 0.2, 0.05, 0.015, 0.003] as const;
export const spaceShip = worldKind({
  id: 'space-ship',
  under: ['body', 'system', 'galaxy'],
  imagined: true,
  ...going<Ship, Piece>('space-ship', (n, place, t) => shipItem(n, place, shipOf(t.seed, { sunWm2: t.sunWm2 }))),
  reachM: (item: Item<Ship, Piece>) => parts(item.data).reachM * 1.001,
  ...craftLevels('ship', MESHES, cutsM, build),
  row: { fixed: { ...STUFF_ROW, warm_k: 'f32', lit: 'f32' }, time: { way: 'f32' } },
  fixed: (s: Ship) => ({ ...MATTER, warm_k: s.pushing ? placedDrive(s).coolerK : 0, lit: s.crew ? ROOM_K : 0 }),
  time: (s, t) => ({ way: 2 * Math.PI * phase(t, rate(60 / s.spinRpm)) }),
  piece: { row: PIECE_ROW, values: pieceValues },
});

// source: cloud/spacecraft (mars-spin)
export const marsSpin = (pushing = false): Ship => ({ seed: 52, year: 2055, loadKg: 30000, crew: 6, days: 700, speed: 5200, burnDays: 0.06, gravity: 3.7, spinRpm: 4, sides: 3, sinkK: 120, pushing });
// source: cloud/spacecraft mix.rs; W/m2
export function shipOf(seed: number, place: { sunWm2: number } = { sunWm2: 600 }): Ship {
  const s = marsSpin(), by = (n: number, least: number, most: number) => least * (most / least) ** randF32(seed, 7300, n, 0);
  return { ...s, seed, year: Math.round(s.year + 40 * (randF32(seed, 7300, 9, 0) - 0.25)), loadKg: s.loadKg * by(0, 0.45, 2.4), crew: Math.max(1, Math.round(s.crew * by(1, 0.6, 1.9))), days: s.days * by(2, 0.5, 2), speed: s.speed * by(3, 0.75, 1.1), gravity: s.gravity * by(4, 0.6, 1.3), spinRpm: s.spinRpm * by(5, 0.8, 1.25), sinkK: place.sunWm2 > 1200 ? 215 : 120 };
}
export const shipItem = (n: number, place: Item<Ship>['place'], s: Ship): Item<Ship, Piece> | null => {
  const drive = work(s);
  if (!drive.ok) {
    const { speedMs, burnDays } = drive.error;
    noteFault(`No ship does ${speedMs} m/s in ${burnDays} days with this drive. Leaving it out.`);
    return null;
  }
  const { pieces, groups } = parts(s, drive.value);
  return { n, place, data: s, pieces, groups };
};
