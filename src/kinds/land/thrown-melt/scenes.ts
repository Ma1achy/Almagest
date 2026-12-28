import { onSite, type KindScene } from '../../../engine/run/things/scene';
import { JET, meltsOf, type Melt } from './index';

const all = meltsOf(JET);
export const scenes: readonly KindScene<Melt>[] = [
  { name: 'one jet', items: all.map((m, n) => onSite(n, m.mid, m)), eye: [0, -30, 3], to: [0, 0, 4], fovDeg: 30, sun: { heightDeg: -6, azimuthDeg: 250 }, like: ['planet-lava-images/lake-close'] },
];
