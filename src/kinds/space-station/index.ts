/**
 * A crewed space station of our day: launched pieces, a bolted beam, wide wings. Its power gives the wings, its heat the coolers. Its wings turn to the sun, its
 * windows are lit, and it goes round its world on an orbit (craft/orbit.ts). NEEDS.md says what is still missing.
 */
import { kind, type Item } from '../../engine/kind';
import { randF32 } from '../../core/rng';
import craftWgsl from '../../makers/craft/craft.wgsl?raw';
import { PIECE_ROW, jobsOf, meshesOf, pieceValues, type Piece } from '../../makers/craft/pieces';
import { MATTER, ROOM_K, STUFF_ROW, STUFF_WORDS, stuffCode } from '../../makers/craft/stuff';
import { going } from '../../makers/craft/going';
import { MESHES, build, parts, type Station } from './form';
import wgsl from './station.wgsl?raw';

/** Off by at most this, m, from far to near: what is thinner is left out, but for the bars of the beams. */
const OFF = [1.5, 0.25, 0.06, 0.015, 0.003] as const;
export const spaceStation = kind({
  id: 'space-station',
  under: ['body', 'system', 'galaxy'],
  ...going<Station, Piece>('space-station', (n, place, t) => stationItem(n, place, stationOf(t.seed, { sunWm2: t.sunWm2, shade: t.shade }))),
  reachM: (item: Item<Station, Piece>) => parts(item.data).reachM * 1.001,
  levels: OFF.map((lengthM, l) => { const { own, more } = meshesOf(MESHES, l); return { error: () => ({ lengthM, light: 0.01 }), bytes: () => [0, 2e5, 1.2e6, 4.5e6, 9e6][l]!, ...own, more, ...l === 0 && { whole: true as const } }; }),
  row: { fixed: { ...STUFF_ROW, lit: 'f32' } },
  fixed: (s: Station) => ({ ...MATTER, lit: s.crew ? ROOM_K : 0 }),
  piece: { row: PIECE_ROW, values: pieceValues },
  jobs: jobsOf(MESHES, OFF, 100, build),
  gpu: { gloss: true, wgsl: `${STUFF_WORDS}\n${craftWgsl}\n${stuffCode('space_station')}\n${wgsl}` },
});

/** Station number `seed` at a place: sunlight there, W/m2, and the share of each turn spent in shadow. Seven people and what they use are the makers' numbers; others differ about them. */
export function stationOf(seed: number, place: { sunWm2: number; shade: number } = { sunWm2: 1361, shade: 0.38 }, wingsRad: Station['wingsRad'] = 'sun'): Station {
  const u = (n: number) => randF32(seed, 7200, n, 0), spread = (least: number, most: number, n: number) => least * (most / least) ** u(n);
  return { seed, crew: Math.round(7 * spread(0.6, 1.9, 0)), eachW: 5500, workW: 36000 * spread(0.6, 1.7, 1), ...place, sinkK: place.sunWm2 > 1200 ? 215 : 120, cellShare: 0.2, coolerK: 277, pieceM: 4.4, wingsRad };
}
/** The makers' own one, `station-now`. */
export const stationNow = (wingsRad: Station['wingsRad'] = 'sun'): Station => ({ seed: 11, crew: 7, eachW: 5500, workW: 36000, sunWm2: 1361, shade: 0.38, sinkK: 215, cellShare: 0.2, coolerK: 277, pieceM: 4.4, wingsRad });
export const stationItem = (n: number, place: Item<Station>['place'], s: Station): Item<Station, Piece> => { const { pieces, groups } = parts(s); return { n, place, data: s, pieces, groups }; };
