/** Every place opens by its name, seen from over its ground, and a link finds it again. A world takes seconds, so the names are shared out over four files. Whole worlds of the atlas: tests/unit/atlas/scenes.test.ts. */
import '../../../src/makers/alien/ossar-code';
import { expect, it } from 'vitest';
import { systemFrames } from '../../../src/engine/body/scene';
import { isAbove } from '../../../src/makers/alien/above';
import { oldView } from '../../../src/makers/alien/places';
import { EFFECTS } from '../../../src/makers/ground/effects/index';
import { keptOf, spotOf } from '../../../src/makers/ground/kept';
import type { PlacedLand } from '../../../src/kinds/planet/land/placed';
import { STORE } from '../../../src/core/cube';
import { holdPage } from '../../../src/kinds/planet/land/held';
import { NAMED, namedPlace } from '../../../src/ui/by-name';
import { rig } from './rig';

/** Places whose old pictures were taken from very high up, and from how high, m. */
const HIGH: Readonly<Record<string, number>> = { /* a whole delta: cloud/rivers-lakes, delta-orbit.png */ 'ground-river-delta': 160e3, /* planet-high.png and planet-orbit.png of the same */ 'ground-river-planet-high': 25e3, 'ground-river-planet-orbit': 270e3, 'effect-river-glint': 270e3, /* cloud/planet-aurora, plane.png and orbit.png */ 'effect-aurora-plane': 13e3, 'effect-aurora-orbit': 416e3 };
/** Its kept level and the eye of its old picture. */
export const keptAt = (p: PlacedLand) => { if (p.alien) return { level: spotOf(p.alien.id)!.level, eye: oldView(p.alien).eye }; const k = keptOf(p.maker), high = p.effect ? EFFECTS[p.effect]?.curtains?.highM : undefined; const from = p.effect ? EFFECTS[p.effect]?.from : undefined; if (from) return { ...k, ...from }; return high === undefined ? k : { ...k, eye: [k.eye[0], k.eye[1], high] as const }; };
/** A place reads its heights from the pages that the ground's worker made: here six flat ones, at the level of its land. */
export function pagesCome(id: string): void {
  const w = namedPlace(id)!.make(0n as never).spheres.find(s => s.id === 'world')!, p = w.land?.place; if (!p) return;
  const page = { midM: keptAt(p).level, steepest: 0, height: new Float32Array(2 * STORE * STORE), share: new Uint8Array(4 * STORE * STORE), state: new Uint8Array(4 * STORE * STORE), names: [0, 1, 2, 3, 4] } as never; for (let face = 0; face < 6; face++) holdPage(w.land!, w.radiusM, { face, level: 0, i: 0, j: 0 }, page);
}
export function opensAll(part: number): void {
  it.each(NAMED.filter(n => !n.id.startsWith('atlas-')).filter((_, n) => n % 4 === part).map(n => [n.id] as const))('opens %s', async id => {
  const { m, engine } = rig(720, 450); m.attach(engine); pagesCome(id); expect(await engine.openNamed(namedPlace(id)!)).toBe(true);
  const s = engine.system!, c = engine.session.camera, g = systemFrames(s).solid.find(x => x.ground.id.endsWith('/world/ground'))!; expect(s.frame.id).toBe(id);
  const eye = c.place!.at, high = Math.hypot(...eye.offset), up = eye.offset.map(x => x / high) as [number, number, number]; expect(eye.frame.id).toBe(g.ground.id);
  // Over the ground, and near enough to it to be the old picture's eye. A giant has none: there the eye is at the height its old picture counts from.
  const land = s.spheres.find(x => x.id === 'world')!.land, p = land?.place;
  // A place's own ground is not in the flat pages: some eyes stand in a hollow of it. There the eye is at the kept level and its old height, on the globe's round.
  if (p) { const { level, eye: [x, y, z] } = keptAt(p); expect(high - g.radius).toBeCloseTo(Math.hypot(g.radius + level + z!, x!, y!) - g.radius, 2); }
  else expect(high - g.radius).toBeGreaterThan(-1); expect(high - g.radius - (g.height?.(up) ?? 0)).toBeLessThan(p?.alien && (p.alien.cam === 'orbit' || isAbove(p.alien.id)) ? 5e7 : /^aurora-/.test(id) ? 1e9 : HIGH[id] ?? 5000); expect(c.flyQuat!.every(Number.isFinite)).toBe(true); expect(c.fovYDeg).toBeGreaterThan(id === 'effect-mirage' ? 3 : 5);
  // A link finds it again.
  const kept = engine.extra(); engine.loadScene('two-suns'); engine.putExtra(kept); expect(engine.system!.frame.id).toBe(id);
}, 120000);
}
