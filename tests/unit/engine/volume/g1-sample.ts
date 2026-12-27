import { GalaxyPotential } from '../../../../src/makers/galaxy/physics/potential';

// A compact, low-spin MW analogue on the all-galaxy Moster median.
export const milkyWay = { stellarMass: 5.5e10, gasMass: 1e10, lambda: 0.016 };

export function sequence(haloPrior: 'moster' | 'spiral') {
  return Array.from({ length: 31 }, (_, i) => {
    const stellarMass = 1e9 * 200 ** (i / 30);
    // Illustrative gas-rich dwarfs through gas-poor spirals. Hold this
    // assumption and median spin fixed when comparing halo selections.
    const gasMass = 2.5e9 * Math.sqrt(stellarMass / 1e9);
    return new GalaxyPotential({ stellarMass, gasMass, haloPrior });
  });
}

export function flatSpeed(p: GalaxyPotential) {
  return [5, 6, 7].reduce((sum, u) => sum + p.circularSpeed(u * p.rd), 0) / 3;
}

export function btfr(p: GalaxyPotential) {
  const x = Math.log10(flatSpeed(p));
  const y = Math.log10(p.stars.mass + p.bulge.mass + p.gas.mass + (p.atomic?.mass ?? 0));
  return { x, y, residual: y - 3.85 * x - 1.99 }; // Lelli et al. (2019), Table 1
}
