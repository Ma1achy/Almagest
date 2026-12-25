import { onSite, type KindScene } from '../../engine/scene';
import { animalAt, type Animal, type Part } from './index';

const at = onSite(0, [0, 0, 0], 0).place;
export const scenes: readonly KindScene<Animal, Part>[] = [
  { name: 'threestep', items: [animalAt(1, at, { design: 'threestep', pose: 'alert' })], eye: [4, -5, 1.5], to: [0, 0, 1.4], fovDeg: 30, sun: { heightDeg: 24, azimuthDeg: 235 } },
];
