import { nitrogen } from '../../../universe/systems/air/sea';
import type { Body } from '../../../universe/systems/record';
import type { AuroralOval } from './records';

export function auroralAirOf(body: Pick<Body, 'mix' | 'make'>): AuroralOval['airSpecies'] {
  const gases = body.mix?.gases;
  if (!gases) return body.make === 'giant' || body.make === 'neptune' ? 'hydrogen' : 'air';
  const hydrogen = gases.h2 ?? 0;
  const carbonDioxide = gases.co2 ?? 0;
  const air = nitrogen(gases) + (gases.o2 ?? 0);
  if (hydrogen > Math.max(carbonDioxide, air, gases.he ?? 0, gases.ch4 ?? 0, gases.so2 ?? 0)) return 'hydrogen';
  return carbonDioxide > Math.max(air, hydrogen, gases.he ?? 0, gases.ch4 ?? 0, gases.so2 ?? 0) ? 'carbon dioxide' : 'air';
}
