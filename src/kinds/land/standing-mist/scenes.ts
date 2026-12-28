import { onSite, type KindScene } from '../../../engine/run/things/scene';
import type { Standing } from './index';

export const scenes: readonly KindScene<Standing>[] = [
  { name: 'mist of an oak wood', items: [onSite(0, [0, 0, 1.6], { loss: 0.0022, ahead: 0.72 })], eye: [0, 0, 1.6], to: [0, 40, 2], fovDeg: 45, sun: { heightDeg: 40, azimuthDeg: 325 }, like: ['plant-kinds-images/views/oakwood'] },
  { name: 'low fog of a bog', items: [onSite(0, [0, 0, 1.3], { loss: 0, ahead: 0.72, low: { loss: 0.004, upTo: -1, falls: 1 } })], eye: [0, 0, 1.3], to: [0, 40, 1], fovDeg: 60, sun: { heightDeg: 12, azimuthDeg: 325 }, like: ['cinematic-light moon-bog'] },
];
