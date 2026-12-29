import { onSite, type KindScene } from '../../engine/scene';
import { CASTS } from '../../fauna/cast/casts';
import { castScene } from '../../fauna/cast/scenes';
import { animalAt, type Animal, type Part } from '../../fauna/kind';
import { REEF } from '../../fauna/reef/reef';

const LIKE: Readonly<Record<string, string>> = { 'hell-creek': 'dinosaurs-images/rounds/05-hell-creek', 'jurassic-plain': 'dinosaurs-images/rounds/05-jurassic-plain', 'jehol-lake': 'dinosaurs-images/rounds/05-jehol-lake' };
const HERE = onSite(0, [0, 0, 0], 0).place;
/** The nineteen fish, jelly, ray, turtle and whale in rows of five, each at the same length. */
const kinds: KindScene<Animal, Part> = { name: 'swimmers', heavy: true, like: ['reef-life-images/kinds-swimmers'], eye: [0, -9, 0], to: [0, 0, 0], fovDeg: 36, sun: { heightDeg: 60, azimuthDeg: 200 }, get items() { return REEF.map((kind, i) => animalAt(i, { ...HERE, offset: [(i % 5 - 2) * 1.35 + 0.45, 0, (2 - Math.floor(i / 5)) * 1.1] }, { design: kind, pose: '', swims: { kind } })); } };
export const scenes: readonly KindScene<Animal, Part>[] = Object.keys(CASTS).filter(c => !CASTS[c]!.imagined).map(c => ({ c, s: castScene(c, LIKE[c]) })).map(({ c, s }) => { if (c === 'run') delete s.heavy; return s; }).concat(kinds);
