import paints from '../../../../core/physics/light/paints.json';
import { season, type Pigment } from '../../../../core/physics/light/pigment';
import { formulaElements, mixElementShares } from './elements';
import type { StuffSeed } from './numbers';
import { LEAF_M, TURNED, barkLight, leafLight, slabOf, thinLight, type ThinLight } from '../leaves';
import { WILD_LEAVES, WILD_PAINTS } from '../wild';

const SRC_GROWING = 'living-ground/plants.ts and herbs.ts (cloud/living-places adea8756b): likely values, not measured';
const SRC_LEAVES = 'core/light/pigment.ts up to 0.75 um; beyond it water absorption from memory';
const SRC_DRAW = 'photo-real/src/draw.rs (cloud/photo-real a27722a7e): three-colour leaf slab, not measured';
const SRC_LIVING = 'PRIOR: Niklas (1992) Plant Biomechanics & moist plant tissue tables';
const SRC_RADIO = 'PRIOR: Ulaby & El-Rayes (1987) microwave dielectric spectrum of vegetation';

const EL_BARK = formulaElements('C6 H10 O5');
const EL_LEAF = mixElementShares([
  { elements: formulaElements('H2 O'), massShare: 0.72 },
  { elements: EL_BARK, massShare: 0.26 },
  { elements: formulaElements('C55 H72 Mg N4 O5'), massShare: 0.02 },
]);

function opaquePlantSeed(id: string, refl: readonly number[]): StuffSeed {
  return {
    id,
    kind: 'wood',
    bonding: 'organic',
    elements: EL_BARK,
    elementsSource: SRC_LIVING,
    densityKgM3: 500,
    grainDensityKgM3: 1450,
    bodySource: SRC_LIVING,
    youngPa: 5e8,
    poisson: 0.3,
    lossFactor: 0.05,
    flowResistancePaSM2: 3e6,
    pullPa: 8e6,
    pushPa: 12e6,
    strengthSource: SRC_LIVING,
    heatHeldJKgK: 1700,
    inertiaJm2Ks05: 500,
    thermalSource: SRC_LIVING,
    ...barkLight(refl),
    index: 1.45,
    opticsSource: SRC_GROWING,
    grainM: 5e-4,
    permittivity: 2.6,
    lossTangent: 0.04,
    radioSource: SRC_RADIO,
  };
}

function thinPlantSeed(id: string, optics: ThinLight, opticsSource: string): StuffSeed {
  return {
    id,
    kind: 'plant',
    bonding: 'organic',
    elements: EL_LEAF,
    elementsSource: SRC_LIVING,
    densityKgM3: 800,
    grainDensityKgM3: 1150,
    bodySource: SRC_LIVING,
    youngPa: 2e8,
    poisson: 0.4,
    lossFactor: 0.1,
    pullPa: 6e6,
    pushPa: 4e6,
    strengthSource: SRC_LIVING,
    heatHeldJKgK: 2800,
    inertiaJm2Ks05: 600,
    thermalSource: SRC_LIVING,
    ...optics,
    index: 1.42,
    opticsSource,
    grainM: 4e-5,
    permittivity: 18,
    lossTangent: 0.15,
    radioSource: SRC_RADIO,
  };
}

const plantEntrySeed = (id: string, refl: readonly number[], tran?: readonly number[]): StuffSeed => tran ? thinPlantSeed(id, thinLight(refl, tran), SRC_GROWING) : opaquePlantSeed(id, refl);

interface RawTreePaint {
  readonly id: string;
  readonly evergreen?: boolean;
  readonly pigment: Pigment;
  readonly red?: number;
  readonly felt?: number;
  readonly top: readonly number[];
  readonly low: readonly number[];
  readonly odd: readonly number[];
  readonly twig: readonly number[];
  readonly tip?: { readonly refl: readonly number[]; readonly tran?: readonly number[] };
}

function treeSeedsOf(tree: RawTreePaint): StuffSeed[] {
  const out: StuffSeed[] = [];
  if (!tree.evergreen) {
    for (const step of TURNED) out.push(thinPlantSeed(`tree ${tree.id} leaf, ${step} of 8`, leafLight(season(tree.pigment, step / 8, tree.red ?? 0)), SRC_GROWING));
  }
  const baseOptics = leafLight(tree.pigment);
  const feltShare = tree.felt ?? 0;
  const feltSent = baseOptics.sent.map(val => val + feltShare * (0.31 - val));
  out.push(thinPlantSeed(`tree ${tree.id} leaf`, { ...baseOptics, sent: feltSent }, SRC_GROWING));
  out.push(opaquePlantSeed(`tree ${tree.id} top`, tree.top));
  out.push(opaquePlantSeed(`tree ${tree.id} low`, tree.low));
  out.push(opaquePlantSeed(`tree ${tree.id} odd`, tree.odd));
  out.push(opaquePlantSeed(`tree ${tree.id} twig`, tree.twig));
  if (tree.tip) {
    out.push(plantEntrySeed(`tree ${tree.id} tip`, tree.tip.refl, tree.tip.tran));
  }
  return out;
}

// source: PRIOR, steps so sharp that the three colours do not run into each other: what a leaf takes grows fast, and a mean over two of them would be black.
const LEAF_STEPS_UM = [0.35, 0.5069, 0.5071, 0.5799, 0.5801, 5, 5.01, 8];
function makerLeafSeeds(label: string, thinFactor: number): StuffSeed[] {
  const throughShares = [0.7, 0.9, 0.4] as const;
  const slotMap = [2, 2, 1, 1, 0, 0, -1, -1] as const;
  return throughShares.map((through, channel) => {
    const unitRgb = [0, 1, 2].map(idx => (idx === channel ? 0.5 : 0));
    const tranRgb = unitRgb.map(val => val * through * thinFactor);
    const { S: scatter, K: losses } = slabOf(unitRgb, tranRgb);
    const stepLosses = [losses[2]!, losses[2]!, losses[1]!, losses[1]!, losses[0]!, losses[0]!, 50, 50];
    return thinPlantSeed(
      `maker ${label} colour ${channel + 1}`,
      {
        wavelengthUm: LEAF_STEPS_UM,
        sent: slotMap.map(slot => (slot === channel ? 0.5 : 0.02)),
        lossPerM: stepLosses.map(val => val / LEAF_M),
        scatterPerM: scatter / LEAF_M,
      },
      SRC_DRAW,
    );
  });
}

const wildSeeds = (): StuffSeed[] => [
  ...WILD_LEAVES.map(l => thinPlantSeed(l.id, leafLight(l.pigment), SRC_LEAVES)),
  ...WILD_PAINTS.map(p => plantEntrySeed(p.id, p.refl, p.petal && p.refl.map(x => 0.45 * x))),
];

const rawSubstances: readonly { readonly id: string; readonly refl: readonly number[]; readonly tran?: readonly number[] }[] = paints.substances;
const rawTrees: readonly RawTreePaint[] = paints.trees;

export const PLANT_STUFF_SEEDS: readonly StuffSeed[] = [
  ...rawSubstances.map(item => plantEntrySeed(item.id, item.refl, item.tran)),
  ...rawTrees.flatMap(treeSeedsOf),
  ...makerLeafSeeds('leaf', 0.95),
  ...makerLeafSeeds('dry leaf', 0.25),
  ...wildSeeds(),
];
