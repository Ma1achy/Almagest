import { onSite, type KindScene } from '../../engine/scene';
import { someBird, type Fowl } from './index';

const at = (x: number, y: number, z = 0) => onSite(0, [x, y, z], 0).place;
/** One bird from its left side, `m` metres off, framed as in the first maker's portraits: `tall`: height of the picture, m; its middle `high` over the ground or the water and `aside` to the right. */
const portrait = (id: string, how: 'swims' | 'stands', m: number, tall: number, high: number, aside: number): KindScene<Fowl> => {
  const x = -0.88 * aside, y = 0.47 * aside;
  return { name: id, like: [`birds-images/portraits/${id.replace(/ /g, '-')}.png`], items: [someBird(1, at(0, 0), id, how, false, 0)], eye: [0.47 * m + x, 0.88 * m + y, high + 0.07 * m], to: [x, y, high], fovDeg: 2 * Math.atan(0.5 * tall / m) * 180 / Math.PI, sun: { heightDeg: 26, azimuthDeg: 40 } };
};
export const scenes: readonly KindScene<Fowl>[] = [
  portrait('mallard', 'swims', 4, 0.345, 0.051, -0.027),
  portrait('robin', 'stands', 2, 0.093, 0.042, 0.005),
  portrait('mute swan', 'swims', 9, 0.806, 0.228, -0.034),
  { name: 'a beat', like: ['birds-images/clip-takeoff.png'], items: [someBird(1, at(0, 0, 1.2), 'mallard', 'flies', false, 0)], eye: [0.6, 5, 1.6], to: [0, 0, 1.2], fovDeg: 14, sun: { heightDeg: 26, azimuthDeg: 60 } },
  { name: 'drakes and ducks', like: ['birds-images/48-mallards.png'], items: Array.from({ length: 12 }, (_, i) => someBird(i, at(0.9 * (i % 4) - 1.35, 0.9 * Math.floor(i / 4)), 'mallard', 'swims', i % 3 === 1)), eye: [1, 9, 2.4], to: [0, 0.9, 0.1], fovDeg: 26, sun: { heightDeg: 26, azimuthDeg: 60 } },
  { name: 'far off', items: [someBird(1, at(0, 0, 6), 'mute swan', 'flies', false, 0)], eye: [30, 220, 4], to: [0, 0, 6], fovDeg: 5, sun: { heightDeg: 26, azimuthDeg: 60 } },
];
