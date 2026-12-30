import type { AuroralOval } from '../magnetism/records';

export interface Glow {
  readonly um: number;
  readonly rayleighs: number;
  readonly name: string;
}

// source: from memory, PRIOR, after Broadfoot and Kendall 1968, J. Geophys. Res. 73, 426: the night sky of the Earth, rayleighs looking up.
const AIR: readonly Glow[] = [
  { um: 0.5577, rayleighs: 250, name: 'oxygen green' },
  { um: 0.5893, rayleighs: 50, name: 'sodium' },
  { um: 0.6300, rayleighs: 100, name: 'oxygen red' },
  { um: 0.7620, rayleighs: 6000, name: 'molecular oxygen near infrared' },
];
// source: from memory, PRIOR, after the night sides seen by Venus Express and Mars Express: the oxygen band of CO2 airs at night, and a faint green line.
const CARBON_DIOXIDE: readonly Glow[] = [
  { um: 1.27, rayleighs: 400, name: 'molecular oxygen infrared' },
  { um: 0.5577, rayleighs: 10, name: 'oxygen green' },
];
// source: PRIOR from Galileo and Cassini night sides, hydrogen airs glow faintly in the infrared and Lyman alpha.
const HYDROGEN: readonly Glow[] = [{ um: 3.53, rayleighs: 500, name: 'H3+ infrared' }, { um: 0.1216, rayleighs: 700, name: 'Lyman alpha' }];

const BY_AIR: Readonly<Record<AuroralOval['airSpecies'], readonly Glow[]>> = { air: AIR, 'carbon dioxide': CARBON_DIOXIDE, hydrogen: HYDROGEN };

// source: PRIOR, the glow is fed by the day's ultraviolet, and follows the star's light reaching the world (1 for the Earth).
export const airglowOf = (air: AuroralOval['airSpecies'], starShare: number): Glow[] =>
  BY_AIR[air].map(glow => ({ ...glow, rayleighs: glow.rayleighs * Math.min(10, Math.max(0, starShare)) }));

// source: CIE 1951 scotopic limit, some light in the visible a dark adapted eye can pick out from about 100 rayleighs of green.
export const visibleGlowR = (glows: readonly Glow[]): number =>
  glows.filter(g => g.um > 0.4 && g.um < 0.68).reduce((sum, g) => sum + g.rayleighs, 0);
