import { hash4, lost, ridges, sat, smooth } from './noise';
import { REACH, TOP, lostCraterSlope, stamp, type Crater, type CraterLaw, type Ground } from './planet-surfaces/craters';
import { crust, plain } from './planet-land/lavafield';
import type { GroundMaker } from './surface';

export interface Impacts {
  nearby: readonly Crater[];
  law: CraterLaw;
  ground: Ground;
}

// source: planet-surfaces/craters.ts, production octaves to the basin list, atmospheric cutoff and diffusive wear.
export const impacts: GroundMaker = {
  name: 'impacts', needs: ['ageGyr', 'gravityMS2', 'pressurePa', 'water'], scalesM: [TOP, .02],
  gives: ['heightM', 'lostSlope', 'rock', 'stones'],
  applies: c => c.rock === 'basalt',
  strength: (_, p) => p.impacts && p.impacts.ground.n1 > 0 ? 1 : 0,
  lay({ texelM }, p) {
    const { nearby, law, ground } = p.impacts!, base = ground.n1;
    for (const k of nearby) {
      const x = p.pM[0] - k.c[0], y = p.pM[1] - k.c[1], z = p.pM[2] - k.c[2];
      const squared = x * x + y * y + z * z;
      if (squared < REACH * REACH * k.R * k.R) stamp(k, Math.sqrt(squared), [x, y, z], texelM, ground, base);
    }
    p.heightM += ground.h;
    p.broken = ground.rubble;
    p.bare = sat(p.bare + ground.fresh + ground.rubble);
    lost.v += lostCraterSlope(texelM, ground.n1, law);
  },
};

// source: land/relief.ts dry highland ridges. Preserve their seed offset and the relief of the plains.
export const highlands: GroundMaker = {
  name: 'highlands', needs: ['gravityMS2', 'heatWm2'], scalesM: [48000, 40],
  gives: ['heightM', 'lostSlope', 'rise'],
  applies: c => c.rock === 'basalt',
  strength: (_, p) => p.reliefM === undefined ? 0 : 1,
  lay({ causes, texelM }, p) {
    const [wideM, fineM] = highlands.scalesM;
    p.heightM += ridges(p.pM, wideM, p.reliefM!, .8, texelM, causes.seed + 100, fineM, p.rise);
  },
};

// source: planet-land/lavafield.ts. Orthogonal projections cover the sphere, blended to zero before foreshortening exceeds 2:1.
export const flows: GroundMaker = {
  name: 'cooled flows', needs: ['heatWm2', 'rock'], scalesM: [190, .07],
  gives: ['heightM', 'lostSlope', 'rock', 'stones'],
  applies: c => c.rock === 'crust',
  strength: (_, p) => p.solid,
  lay({ texelM, seed }, p, strength) {
    const weights = p.up.map(n => smooth(.5, 1, Math.abs(n)));
    const sum = weights[0]! + weights[1]! + weights[2]!;
    for (let i = 0; i < 3; i++) {
      const weight = strength * weights[i]! / sum;
      if (!weight) continue;
      // source: planet-land/lavafield.ts, a phase over one cell of the largest flow feature.
      const side = Math.sign(p.up[i]!);
      const xM = p.pM[(i + 1) % 3]! + flows.scalesM[0] * hash4(i, side, 0, seed) / 2 ** 32;
      const yM = p.pM[(i + 2) % 3]! + flows.scalesM[0] * hash4(i, side, 1, seed) / 2 ** 32;
      plain(xM, yM, texelM, seed);
      p.heightM += weight * crust.h;
      lost.v += weight * weight * crust.lost;
      p.broken += weight * (crust.block + .3 * crust.slab + .012);
      p.tone = (p.tone ?? 0) + weight * (crust.tone + .2 * crust.ropy - .15 * crust.block);
      p.crack = (p.crack ?? 0) + weight * crust.crack;
    }
    p.broken = sat(p.broken);
    p.bare = Math.max(p.bare, p.broken);
  },
};
