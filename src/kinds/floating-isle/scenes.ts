import { onSite, type KindScene } from '../../engine/scene';
import { HOLM, isles, type Isle } from '../../ground/isles/isles';
import { boxesOf, item, type Box } from './index';

/** The eye of alien-lands/views.ts `dawn`, on the axes of its land; 54 degrees across a picture of 16 to 9, looking 117 degrees from x and 9.5 up. */
const EYE = [3000, -4500] as const, AZ = 117 * Math.PI / 180, EL = 9.5 * Math.PI / 180;
let made: ReturnType<typeof item>[] | undefined;
/** Pieces of `holm` before that eye, its place at the middle. The land under them is level here: their heights count from it. */
function dawn() {
  if (made) return made;
  const near = isles(HOLM, -6000, -6000, 6000, 6000, 12).map((i): Isle => ({ ...i, c: [i.c[0] - EYE[0], i.c[1] - EYE[1], i.c[2]] })).filter(i => { const d = Math.hypot(i.c[0], i.c[1]), a = Math.atan2(i.c[1], i.c[0]) - AZ; return d > i.R && 2 * i.R / d > 0.006 && Math.abs(Math.atan2(Math.sin(a), Math.cos(a))) < 0.5 + i.R / d; });
  return made = near.flatMap(boxesOf).map((b, n) => item(n, onSite(n, b.mid, 0).place as never, b));
}
export const scenes: readonly KindScene<Box>[] = [
  { name: 'floating land at dawn', get items() { return dawn(); }, eye: [0, 0, 42], to: [1000 * Math.cos(AZ), 1000 * Math.sin(AZ), 42 + 1000 * Math.tan(EL)], fovDeg: 32, sun: { heightDeg: 9, azimuthDeg: 28 }, like: ['alien-lands-images/views/dawn'] },
];
