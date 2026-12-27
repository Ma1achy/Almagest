import { onSite, type KindScene } from '../../engine/scene';
import { CASTS } from '../../makers/fauna/cast/casts';
import { seaPlaces, type OfSea } from '../../makers/fauna/cast/index';
import { castScene } from '../../makers/fauna/cast/scenes';
import { animalAt, sizeTurn, type Animal, type Part } from '../../makers/fauna/kind';
import { REEF } from '../../makers/fauna/reef/index';

/** The finished pictures and clips of cloud/dinosaurs. */
const LIKE: Readonly<Record<string, string>> = Object.fromEntries([...['hell-creek', 'jurassic-plain', 'jehol-lake', 'fern-coast', 'flier', 'inland-sea', 'nest', 'last-day', 'old-rock', 'scale'].map(n => [n, `dinosaurs-images/finished/${n}`]), ...['run', 'glide', 'walk', 'herd'].map(n => [n, `dinosaurs-images/finished/${n}.mp4`]), ['nest-film', 'dinosaurs-images/finished/nest.mp4']]);
const HERE = onSite(0, [0, 0, 0], 0).place;
/** The nineteen fish, jelly, ray, turtle and whale in rows of five, each at the same length. */
const kinds: KindScene<Animal, Part> = { name: 'swimmers', heavy: true, like: ['reef-life-images/kinds-swimmers'], eye: [0, -9, 0], to: [0, 0, 0], fovDeg: 36, sun: { heightDeg: 60, azimuthDeg: 200 }, get items() { return REEF.map((kind, i) => animalAt(i, { ...HERE, offset: [(i % 5 - 2) * 1.35 + 0.45, 0, (2 - Math.floor(i / 5)) * 1.1] }, { design: kind, pose: '', swims: { kind } })); } };
/** Swimmers of cloud/earth-animals, each where its maker put it before an eye at 0,0,0 that looks along +y. Their pictures are 8 m and 17 m under the sea; a scene of kinds has no sea yet. */
const swum = (name: string, like: string, of: Omit<OfSea, 'part'>, fovDeg: number, up: number): KindScene<Animal, Part> => ({
  name, heavy: true, like: [like], eye: [0, 0, 0], to: [0, 1, up], fovDeg, sun: { heightDeg: 62, azimuthDeg: -10 },
  get items() { const all = seaPlaces(of), last = Math.max(...all.map(q => q.part)); return all.map(({ part, m }, i) => { const { size, turn } = sizeTurn(m); return animalAt(i, { ...onSite(i, [m[3]!, m[7]!, m[11]!], 0).place, turn }, { design: of.is, pose: of.is === 'school' && part === last ? 'specks' : 'still', sea: { ...of, part } }, { size }); }); },
});
const school = swum('herring', 'earth-animals-images/views/school', { is: 'school', words: { n: 1500, t: 1, y: 2.8, z: 0.6, r: 2.4, seed: 2 } }, 44, 0.3);
const whales = swum('whales', 'earth-animals-images/views/whale', { is: 'sea', words: { n: 2, x: -0.7, z: -1.2, dx: 5, dy: 7, dz: 1.1 } }, 47.3, 0);
export const scenes: readonly KindScene<Animal, Part>[] = Object.keys(CASTS).filter(c => !CASTS[c]!.imagined).map(c => ({ c, s: castScene(c, LIKE[c] ?? (c.startsWith('near-') ? `dinosaurs-images/finished/${c}` : undefined)) })).map(({ c, s }) => { if (c === 'run') delete s.heavy; return s; }).concat(kinds, school, whales);
