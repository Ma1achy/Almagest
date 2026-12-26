/** What the sea about floating islands must know of them (kinds/planet/living/shaders/rims.wgsl), without their core. */
import type { IsleView } from './isles';

/** Half its length and width, width of the drowned bench round it, and depth at the bench's lip, m (makers/alien-seas/core/planet-ocean/src/isle/plan.rs, which a test holds these to). */
export const RIMS = { quillborne: [100, 66, 29, 8.5], 'cinder-raft': [46, 27, 5, 1], 'reed-bog': [60, 44, 2, 0.5], 'old-one': [74, 70, 9, 2.5], leaning: [84, 60, 15, 8.5], 'going-down': [92, 62, 17, 8.5] } as const;
type Lies = readonly [name: keyof typeof RIMS, x: number, y: number, yaw: number];
const ALONE: Partial<Record<IsleView, keyof typeof RIMS>> = { 'close-root': 'cinder-raft', sinking: 'going-down', raft: 'cinder-raft', bog: 'reed-bog', old: 'old-one', 'old-below': 'old-one', leaning: 'leaning' };
/** The islands of the view `group`; every other view has one, at its middle. */
const GROUP: readonly Lies[] = [['quillborne', 0, 0, 0], ['leaning', 330, 250, 0.1], ['old-one', 150, -190, 0.4], ['cinder-raft', -40, -170, -0.2], ['going-down', 760, -60, 0.05], ['reed-bog', 420, -260, 0]];
/** What the sea about them asks of a view's islands (kinds/planet/living/shaders/rims.wgsl). */
export const isleRims = (v: IsleView) => (v === 'group' ? GROUP : [[ALONE[v] ?? 'quillborne', 0, 0, 0] as Lies]).map(([name, x, y, yaw]) => { const [a, b, bench, lip] = RIMS[name]; return { name, at: [x, y] as const, yaw, half: [a, b] as const, bench, lip }; });
