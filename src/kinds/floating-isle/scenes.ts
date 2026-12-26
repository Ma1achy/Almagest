import { onSite, type KindScene } from '../../engine/scene';
import { HOLM, isles, type Isle } from '../../makers/ground/isles/isles';
import { fallsOf, puffsOf } from '../../makers/ground/isles/growth';
import { boxesOf, dressed, item, type Box } from './index';

/** The eye of makers/alien/old/alien-lands/views.ts `dawn`, on the axes of its land; 54 degrees across a picture of 16 to 9, looking 117 degrees from x and 9.5 up. */
const EYE = [3000, -4500] as const, AZ = 117 * Math.PI / 180, EL = 9.5 * Math.PI / 180;
/** Wind, m/s, and the pieces that have cloud, as that view has them. */
const WIND = [3, 1.5] as const, CLOUDED = 26;
let made: ReturnType<typeof item>[] | undefined;
/** Those pieces, for the scene of their strands and trees too. */
export const DAWN_VIEW = { eye: [0, 0, 42], to: [1000 * Math.cos(AZ), 1000 * Math.sin(AZ), 42 + 1000 * Math.tan(EL)], fovDeg: 32, sun: { heightDeg: 9, azimuthDeg: 28 } } as const;
/** Pieces of `holm` before that eye, its place at the middle. The land under them is level here: their heights count from it. */
export const dawnIsles = (): Isle[] => isles(HOLM, -6000, -6000, 6000, 6000, 12).map((i): Isle => ({ ...i, c: [i.c[0] - EYE[0], i.c[1] - EYE[1], i.c[2]] })).filter(i => { const d = Math.hypot(i.c[0], i.c[1]), a = Math.atan2(i.c[1], i.c[0]) - AZ; return d > i.R && 2 * i.R / d > 0.006 && Math.abs(Math.atan2(Math.sin(a), Math.cos(a))) < 0.5 + i.R / d; });
function dawn() {
  if (made) return made;
  const near = dawnIsles();
  const clouded = new Set(near.filter(i => i.R > 90).slice(0, CLOUDED));
  return made = near.flatMap(i => dressed(boxesOf(i), [...fallsOf(HOLM, i, WIND), ...clouded.has(i) ? puffsOf(i, 3, WIND, 0.8) : []])).map((b, n) => item(n, onSite(n, b.mid, 0).place as never, b));
}
export const scenes: readonly KindScene<Box>[] = [
  { name: 'floating land at dawn', get items() { return dawn(); }, eye: [0, 0, 42], to: [1000 * Math.cos(AZ), 1000 * Math.sin(AZ), 42 + 1000 * Math.tan(EL)], fovDeg: 32, sun: { heightDeg: 9, azimuthDeg: 28 }, like: ['alien-lands-images/views/dawn'] },
];
