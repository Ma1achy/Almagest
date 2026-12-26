/**
 * A ship for people between two worlds, some thirty years from now: a reactor that heats hydrogen, tanks, goods, and cabins on turning arms. Its task decides its size (work.ts).
 * It goes round a world on an orbit (craft/orbit.ts), its arms turn by the clock and its windows are lit. The light of its drive and a point when far are still missing (../space-station/NEEDS.md).
 */
import { kind, type Item } from '../../engine/kind';
import { randF32 } from '../../core/rng';
import craftWgsl from '../../makers/craft/craft.wgsl?raw';
import { PIECE_ROW, jobsOf, meshesOf, pieceValues, type Piece } from '../../makers/craft/pieces';
import { MATTER, ROOM_K, STUFF_ROW, STUFF_WORDS, stuffCode } from '../../makers/craft/stuff';
import { phase, rate } from '../../universe/clock';
import { going } from '../../makers/craft/going';
import { MESHES, build, parts } from './form';
import { work, type Ship } from './work';
import wgsl from './ship.wgsl?raw';

/** Off by at most this, m, from far to near: what is thinner is left out, but for the bars of the beams. */
const OFF = [1, 0.2, 0.05, 0.015, 0.003] as const;
export const spaceShip = kind({
  id: 'space-ship',
  under: ['body', 'system', 'galaxy'],
  imagined: true,
  ...going<Ship, Piece>('space-ship', (n, place, t) => shipItem(n, place, shipOf(t.seed, { sunWm2: t.sunWm2 }))),
  reachM: (item: Item<Ship, Piece>) => parts(item.data).reachM * 1.001,
  levels: OFF.map((lengthM, l) => { const { own, more } = meshesOf(MESHES, l); return { error: () => ({ lengthM, light: 0.01 }), bytes: () => [0, 2e5, 1.2e6, 4.5e6, 9e6][l]!, ...own, more, ...l === 0 && { whole: true as const } }; }),
  row: { fixed: { ...STUFF_ROW, warm_k: 'f32', lit: 'f32' }, time: { way: 'f32' } },
  fixed: (s: Ship) => ({ ...MATTER, warm_k: s.pushing ? work(s).coolerK : 0, lit: s.crew ? ROOM_K : 0 }),
  time: (s, t) => ({ way: 2 * Math.PI * phase(t, rate(60 / s.spinRpm)) }),
  piece: { row: PIECE_ROW, values: pieceValues },
  jobs: jobsOf(MESHES, OFF, 100, build),
  gpu: { gloss: true, wgsl: `${STUFF_WORDS}\n${craftWgsl}\n${stuffCode('space_ship')}\n${wgsl}` },
});

/** The makers' own one, `mars-spin`: six people, 30 t of goods, 700 days, a third of their weight on the way. */
export const marsSpin = (pushing = false): Ship => ({ seed: 52, year: 2055, loadKg: 30000, crew: 6, days: 700, speed: 5200, burnDays: 0.06, gravity: 3.7, spinRpm: 4, sides: 3, sinkK: 120, pushing });
/** Ship number `seed` at a place with this sunlight, W/m2: a relative of it. What varies, and how far, is the makers' list (spacecraft/src/mix.rs): each answered by another ship, not a stretched one. */
export function shipOf(seed: number, place: { sunWm2: number } = { sunWm2: 600 }): Ship {
  const s = marsSpin(), by = (n: number, least: number, most: number) => least * (most / least) ** randF32(seed, 7300, n, 0);
  return { ...s, seed, year: Math.round(s.year + 40 * (randF32(seed, 7300, 9, 0) - 0.25)), loadKg: s.loadKg * by(0, 0.45, 2.4), crew: Math.max(1, Math.round(s.crew * by(1, 0.6, 1.9))), days: s.days * by(2, 0.5, 2), speed: s.speed * by(3, 0.75, 1.1), gravity: s.gravity * by(4, 0.6, 1.3), spinRpm: s.spinRpm * by(5, 0.8, 1.25), sinkK: place.sunWm2 > 1200 ? 215 : 120 };
}
export const shipItem = (n: number, place: Item<Ship>['place'], s: Ship): Item<Ship, Piece> => { const { pieces, groups } = parts(s); return { n, place, data: s, pieces, groups }; };
