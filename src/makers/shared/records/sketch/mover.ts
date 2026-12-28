import type { WayParts } from '../../../built/ways/record';
import { FRAME, onto } from './svg';

const UNDER = 0.35;
export function moverSketch({ body: { lengthM, heightM }, land, water, air, burrow, space }: WayParts): string {
  const to = onto([0, -UNDER * heightM, lengthM, heightM]), can = Object.entries({ land: land.enabled, water: water.canSwim, air: air.enabled, burrow: burrow.enabled, space: space.enabled }).flatMap(([name, able]) => able ? [name] : []);
  return `<polygon points="${[[0, 0], [lengthM, 0], [lengthM, heightM], [0, heightM]].map(([x = 0, y = 0]) => `${to.x(x)},${to.y(y)}`).join(' ')}" fill="none" stroke="#ccc"/><text x="${FRAME.width / 2}" y="${FRAME.height - 4}" fill="#ccc" font-size="10" text-anchor="middle">${can.join(', ')}</text>`;
}
