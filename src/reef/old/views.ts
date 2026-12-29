// The old maker's own text (cloud/reef-life 38752a019, photoreal/tools/objects/reef-life/views.ts). Only where it imports from is changed.
// Named pictures. Each gives a scene and where the eye stands.
import { Mesh, Scene, UNIT, type V3 } from '../../alien/old/living-ground/kit.ts';
import { CORALS, colony } from './coral.ts';
import { stuff, BASE } from '../../fauna/reef/stuff.ts';
export interface View { scene: Scene; view: Record<string, number | number[]> }
export const VIEWS: Record<string, () => View> = {};
export const card = (sc: Scene, z = -3): void => { const M = new Mesh(), m = stuff(sc, 'card', () => ({ base: BASE.dull, bump: 0 })), a = [[-300, -300], [300, -300], [300, 300], [-300, 300]].map(([x, y]) => M.vert([x!, y!, z], [0, 0, 1], 0, 0)); M.tri(a[0]!, a[1]!, a[2]!, m); M.tri(a[0]!, a[2]!, a[3]!, m); sc.put(sc.single(M), UNIT); };
/** One kind alone in plain light, one metre down in clear water. */
export function plain(put: (sc: Scene) => { parts: { mesh?: number; vol?: number; m: number[] }[]; r: number; h: number }, o: { eye?: number; high?: number } = {}): View { const sc = new Scene(), c = put(sc), z = -1.2 - 2 * c.h; card(sc, z); sc.put(sc.object(c.parts), [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, z]); const s = Math.max(c.r, c.h * 0.62), d = s * (o.eye ?? 3.1); return { scene: sc, view: { sea: [0.02, 0, 0, 0.3], sun: [215, 55], eye: [d * 0.30, -d, z + c.h * 0.5 + d * (o.high ?? 0.42)], look: [0, 0, z + c.h * 0.42], fov: 42, size: [800, 640], spp: 12, veil: 0.35, deepest: 1 - z, white: 1, card: z } }; }
for (const c of Object.values(CORALS)) VIEWS['one-' + c.name] = () => plain(sc => colony(sc, c, 3, c.size[0]));
import { SOFT } from './soft.ts';
for (const c of Object.values(SOFT)) VIEWS['one-' + c.name] = () => plain(sc => c.make(sc, 4, c.size[0] * 1.3, 0, p => p), c.name.match(/fan$|plume|whips|star|feather/) ? { eye: 3, high: c.name === 'starfish' ? 0.9 : 0.15 } : {});
import { grass, kelp } from './weed.ts';
for (const n of ['halimeda', 'sargassum', 'red-weed', 'sea-lettuce', 'dictyota']) VIEWS['one-' + n] = () => { const c = SOFT[n]!; return plain(sc => c.make(sc, 4, c.size[0] * 1.2, 0, p => p), { high: 0.3 }); };
VIEWS['one-seagrass'] = () => plain(sc => ({ parts: [{ mesh: sc.add(grass(sc, 1, 0.35, 60, 0, p => p)), m: UNIT }], r: 0.2, h: 0.35 }), { high: 0.15 });
VIEWS['one-kelp'] = () => { const v = plain(sc => kelp(sc, 1, 5, 7, 0, () => [0, 0])); v.view.eye = [0.6, -4.5, -8.4]; v.view.look = [0.4, 0, -8.6]; return v; };
import { FISH, fish, jelly, ray, turtle, whale } from '../../fauna/reef/swim.ts';
const swimmer = (mk: (sc: Scene) => Mesh, d = 1.35, el = 0.12): View => { const v = plain(sc => ({ parts: [{ mesh: sc.add(mk(sc)), m: UNIT }], r: 0.5, h: 0.5 }), {}); const z = -2.2 + 0.35, sc = new Scene(); card(sc, -3.2); { const W = new Mesh(), m = stuff(sc, 'card', () => ({})), a = [[-60, 2.6, -3.2], [60, 2.6, -3.2], [60, 2.6, -0.02], [-60, 2.6, -0.02]].map(q => W.vert(q as V3, [0, -1, 0], 0, 0)); W.tri(a[0]!, a[1]!, a[2]!, m); W.tri(a[0]!, a[2]!, a[3]!, m); sc.put(sc.single(W), UNIT); } sc.put(sc.single(mk(sc)), [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, z]); return { scene: sc, view: { ...v.view, eye: [0.25, -d, z + el], look: [0, 0, z], fov: 48, deepest: 4, card: -2 } }; };
for (const f of Object.values(FISH)) VIEWS['one-' + f.name] = () => swimmer(sc => fish(sc, f, 1, 0.3, 0), 1.25);
VIEWS['one-jelly'] = () => swimmer(sc => jelly(sc, 1, 0.3), 2.3, -0.2); VIEWS['one-ray'] = () => swimmer(sc => ray(sc, 0.2), 1.3, 0.75); VIEWS['one-turtle'] = () => swimmer(sc => turtle(sc, 0.1), 1.3, 0.75); VIEWS['one-whale'] = () => swimmer(sc => whale(sc, 0.2), 1.2, 0.1);
