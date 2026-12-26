import { flows, highlands, impacts, type Impacts } from './substrate';
import { byName } from '../../core/chain';
import type { V3 } from '../../core/sunlight';
import { conditions, SPOT } from './history/conditions';
import type { World as Climate } from './history/world';
import { STONES } from './history/stone';
import { windWear } from './history/laws';
import { ROCK } from './land-kinds/matter';
import { facets } from './rock-look/blocks';
import { gullies, lostSlope } from './planet-land/detail';
import { hull, yardangs } from './planet-land/forms';
import { sand, sea } from './planet-land/sand';
import { dot, fbm, len, lost, mix, noise, sat, shown, smooth } from './noise';

export interface GroundCauses {
  seed: number;
  climate: Climate;
  rock: 'basalt' | 'regolith' | 'ice' | 'crust';
  water: number;
  gravityMS2: number;
  ageGyr: number;
  pressurePa: number;
  heatWm2: number;
}
export interface GroundPoint {
  pM: V3;
  up: V3;
  rise: V3;
  heightM: number;
  sand: number;
  layers: number;
  broken: number;
  runoff: number;
  dry: number;
  solid: number;
  bare: number;
  lostSlope?: number;
  raft?: number;
  impacts?: Impacts;
  reliefM?: number;
  tone?: number;
  crack?: number;
}
type Output = 'heightM' | 'lostSlope' | 'rock' | 'sand' | 'loose' | 'stones' | 'rise';
interface Step {
  seed: number;
  texelM: number;
  causes: GroundCauses;
  wind: number;
  wearM: number;
  spectrum: { wideM: number; rmsM: number; exponent: number };
}
export interface GroundMaker {
  name: string;
  needs: readonly (keyof GroundCauses)[];
  scalesM: readonly [number, number];
  gives: readonly Output[];
  applies?(causes: GroundCauses): boolean;
  strength(step: Step, point: GroundPoint): number;
  lay(step: Step, point: GroundPoint, weight: number): void;
}

const rock = ROCK.basalt!, beds = ROCK.sandstone!;

// source: projection onto the two equatorial planes. The east component on each plane vanishes where its sign changes.
function alongWind(p: GroundPoint, at: (xM: number, yM: number, weight: number) => number): number {
  const [x, y, z] = p.pM, [a, b] = p.up;
  return a * a * at(Math.sign(a) * y, z, a * a) + b * b * at(-Math.sign(b) * x, z, b * b);
}

// source: planet-surfaces/height.ts, dry sand sea, wind-cut beds and gullies below the drainage map.
const dunes: GroundMaker = {
  name: 'dunes', needs: ['climate', 'pressurePa', 'gravityMS2'], scalesM: [520, .077],
  gives: ['heightM', 'lostSlope', 'sand', 'loose'],
  applies: c => c.pressurePa > 0,
  strength: (s, p) => s.wind * p.dry * smooth(.62, .86, p.sand) * smooth(.55, .3, len(p.rise)),
  lay(s, p, w) {
    const [lengthM] = dunes.scalesM;
    let variance = 0;
    const heightM = alongWind(p, (x, y, weight) => {
      sea(x, y, lengthM, 0, s.texelM, s.seed);
      variance += weight ** 2 * sand.lost;
      return sand.h;
    });
    p.heightM += w * heightM;
    const drift = w * (1 - p.up[2] ** 2);
    p.sand = Math.max(p.sand, drift);
    p.bare *= 1 - drift;
    lost.v += w * w * variance;
  },
};

const drainage: GroundMaker = {
  name: 'gullies', needs: ['climate', 'water'], scalesM: [260, 1.2],
  gives: ['heightM', 'lostSlope', 'rock', 'stones'],
  strength: (_, p) => p.runoff * (1 - p.sand) * smooth(.12, .55, len(p.rise)),
  lay(s, p, w) {
    const [wideM, fineM] = drainage.scalesM;
    const cutM = gullies(p.pM, p.up, p.rise, wideM, s.texelM, fineM, s.seed, p.runoff * (1 - p.sand));
    p.heightM += cutM;
    lost.v += lostSlope;
    p.bare = Math.max(p.bare, w);
    p.broken = Math.max(p.broken, w);
  },
};

const flutes: GroundMaker = {
  name: 'yardangs', needs: ['rock', 'climate', 'pressurePa', 'ageGyr'], scalesM: [24, .4],
  gives: ['heightM', 'rock', 'loose'],
  applies: c => c.pressurePa > 0,
  strength: (s, p) => s.wind * sat(s.wearM / flutes.scalesM[0]) * p.dry * p.layers * (1 - p.sand) * smooth(.3, .1, len(p.rise)),
  lay(s, p, w) {
    const v = shown(20, s.texelM);
    if (!v) return;
    let exposed = 0;
    p.heightM += w * v * alongWind(p, (x, y, weight) => {
      yardangs(x, y, flutes.scalesM[0], s.seed);
      const body = smooth(.3, 2, hull.h);
      exposed += weight * body;
      return hull.h + body * (.32 * shown(3.4, s.texelM) * noise(x / 15, y / 1.7, 0, s.seed + 1)
        + .12 * shown(1.2, s.texelM) * noise(x / 4.5, y / .6, 0, s.seed + 2)
        + .03 * shown(.4, s.texelM) * noise(x / .5, y / .3, 0, s.seed + 3));
    });
    p.bare = Math.max(p.bare, w * v * exposed);
  },
};

// source: land-kinds/matter.ts rock joint spacing and step, rock-look/blocks.ts tilted facets.
const joints: GroundMaker = {
  name: 'joints', needs: ['rock', 'ageGyr'], scalesM: [beds.crack!.L, rock.crack!.L],
  gives: ['heightM', 'stones', 'rock'],
  applies: c => c.rock === 'basalt' || c.rock === 'regolith',
  strength: (_, p) => p.bare * (1 - p.sand),
  lay(s, p, w) {
    const [x, y, z] = p.pM;
    for (const kind of [rock, beds]) {
      const { L, step } = kind.crack!;
      const share = shown(L, s.texelM) * w * (kind === beds ? p.layers : 1 - p.layers);
      if (share > 0) p.heightM += share * facets(x, y, z, L, step / L, s.seed);
    }
    p.broken = Math.max(p.broken, w);
  },
};

// source: Bouchaud, Scaling properties of cracks (1997), H ≈ 0.8 on fracture faces.
// Other exponents and amplitudes are the legacy models in planet-surfaces/height.ts and living/relief.ts.
// source: planet-surfaces/height.ts, shortest bend of the ridged ice plains and roughness at 2 m.
const iceBendM = 4.1e4;
function spectrum(causes: GroundCauses): Step['spectrum'] {
  switch (causes.rock) {
    case 'ice': return { wideM: iceBendM, rmsM: .016 * (iceBendM / 2) ** .8, exponent: .8 };
    case 'regolith': return { wideM: 1, rmsM: .012, exponent: .75 };
    case 'crust': return { wideM: 2000, rmsM: .22 * (2000 / 30) ** .8, exponent: .8 };
    case 'basalt': return causes.water > 0 ? { wideM: 60, rmsM: .28, exponent: .85 }
      : { wideM: 40, rmsM: .012 * 40 ** .8, exponent: .8 };
  }
}

const texture: GroundMaker = {
  name: 'surface', needs: ['rock', 'water'], scalesM: [iceBendM, .004],
  gives: ['heightM', 'lostSlope'],
  strength: (_, p) => Math.max(p.solid, p.raft ?? 0),
  lay({ causes, seed, texelM, spectrum }, p, w) {
    const { wideM, rmsM, exponent } = spectrum;
    const exposed = causes.rock === 'basalt' || causes.rock === 'regolith' ? p.bare * (1 - p.sand) : 0;
    const amplitudeM = w * (exposed ? mix(rmsM, mix(rock.rough, beds.rough, p.layers) * wideM ** .8, exposed) : rmsM);
    p.heightM += fbm(p.pM, wideM, amplitudeM, exponent, texelM, seed, texture.scalesM[1]);
  },
};

export const groundMakers: readonly GroundMaker[] = [impacts, highlands, dunes, drainage, flows, flutes, joints, texture];

export type Coverage = (maker: GroundMaker, weight: number) => void;
export function composer(causes: GroundCauses, texelM: number, record?: Coverage) {
  const local = conditions(causes.climate, SPOT);
  const drive = causes.pressurePa > 0 ? local.drive : 0;
  const wearM = windWear(local.flux, local.u, STONES.sandstone.strength, local.blow) * causes.climate.age;
  // source: history/laws.ts sandFlux, fraction of wind stress above threshold.
  const wind = drive > 1 ? 1 - 1 / (drive * drive) : 0;
  const shared = { texelM, causes, wind, wearM, spectrum: spectrum(causes) };
  const layers = groundMakers.filter(maker => !maker.applies || maker.applies(causes)).map(maker => ({
    maker, step: { ...shared, seed: byName(causes.seed, 'land', maker.name) },
  }));
  return (p: GroundPoint) => {
    lost.v = p.lostSlope ?? 0;
    project(p);
    for (const { maker, step } of layers) {
      const strength = sat(maker.strength(step, p));
      if (!strength) continue;
      const beforeM = p.heightM;
      maker.lay(step, p, strength);
      if (maker.gives.includes('rise')) project(p);
      if (record && p.heightM !== beforeM) record(maker, strength);
    }
    p.lostSlope = lost.v;
    return p;
  };
}

function project(p: GroundPoint): void {
  const normal = dot(p.rise, p.up);
  for (let k = 0; k < 3; k++) p.rise[k]! -= normal * p.up[k]!;
}
