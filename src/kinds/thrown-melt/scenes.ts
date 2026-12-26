import { onSite, type KindScene } from '../../engine/scene';
import { JET, meltsOf, type Melt } from './index';

const all = meltsOf(JET);
/** The old pictures themselves are the places lava-lake-*, lava-fissure-dusk and lava-ash-* (makers/land/views-lava.json). */
export const scenes: readonly KindScene<Melt>[] = [
  { name: 'one jet', items: all.map((m, n) => onSite(n, m.mid, m)), eye: [0, -30, 3], to: [0, 0, 4], fovDeg: 30, sun: { heightDeg: -6, azimuthDeg: 250 }, like: ['planet-lava-images/lake-close'] },
];
