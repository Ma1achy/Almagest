import { onSite, type KindScene } from '../../../engine/run/things/scene';
import { DAWN_VIEW, dawnIsles } from '../../../makers/land/local-ground/isles/dawn';
import { HOLM } from '../../../makers/land/local-ground/isles/index';
import { fallsOf, puffsOf } from '../../../makers/land/local-ground/isles/growth';
import { boxesOf, dressed, item, type Box } from './index';

const WIND_MS = [3, 1.5] as const, CLOUDED = 26;
let made: ReturnType<typeof item>[] | undefined;
function dawn() {
  if (made) return made;
  const near = dawnIsles();
  const clouded = new Set(near.filter(i => i.R > 90).slice(0, CLOUDED));
  return made = near.flatMap(i => dressed(boxesOf(i), [...fallsOf(HOLM, i, WIND_MS), ...clouded.has(i) ? puffsOf(i, 3, WIND_MS, 0.8) : []])).map((b, n) => item(n, onSite(n, b.mid, 0).place as never, b));
}
export const scenes: readonly KindScene<Box>[] = [
  { name: 'floating land at dawn', get items() { return dawn(); }, ...DAWN_VIEW, like: ['alien-lands-images/views/dawn'] },
];
