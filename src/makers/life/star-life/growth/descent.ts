import { kinship, relation, type Kinship } from '../spread/outbreak';
import { survive } from '../rules';
import { DEFAULT_HUNTER_LETHAL_N2_BAR, lowerAirNitrogenBar, type StarHost } from '../spread/host';
import { exponentialWait, unitDraw, wordHash } from '../random';

// source: owner's brief parts 1 & 3: Astrophage itself is magnetic plasma with no DNA; Taumoeba is water-carbon DNA life from the home quarry cloud whose nitrogen-killed bodies seed wet nitrogen worlds with shared handedness, catalysts and building blocks.
export const PLASMA_STAR_LIFE_CHEMISTRY = {
  id: 'magnetic-plasma-carbon-shell',
  solvent: 'stellar-plasma',
  scaffold: 'carbon-onion-fullerene',
  genome: 'helical-current-knot',
  energyStore: 'neutrino-mass',
  sharesBiochemistryWithWaterCarbon: false,
} as const;

export interface DescentWorldNode {
  readonly starSeed: number;
  readonly worldId: string;
  readonly worldIndex: number;
  readonly origin: 'taumoeba-panspermia' | 'independent-abiogenesis';
  readonly lineageSeed: number;
  readonly parentStarSeed: number | null;
  readonly stepsFromOrigin: number;
  readonly seededAfterArrivalYears: number;
  readonly chirality: 'left' | 'right';
  readonly kinship: Kinship;
}

export function makePanspermiaWorldNode(options: {
  readonly outbreakOriginSeed: number;
  readonly starSeed: number;
  readonly parentStarSeed: number | null;
  readonly worldId: string;
  readonly worldIndex: number;
  readonly stepsFromOrigin: number;
  readonly seededAfterArrivalYears: number;
}): DescentWorldNode {
  const branchId = wordHash(options.starSeed, options.worldIndex, 91);
  const kin = kinship(options.outbreakOriginSeed, options.stepsFromOrigin, branchId);
  return {
    starSeed: options.starSeed,
    worldId: options.worldId,
    worldIndex: options.worldIndex,
    origin: 'taumoeba-panspermia',
    lineageSeed: options.outbreakOriginSeed,
    parentStarSeed: options.parentStarSeed,
    stepsFromOrigin: options.stepsFromOrigin,
    seededAfterArrivalYears: options.seededAfterArrivalYears,
    chirality: kin.hand > 0 ? 'left' : 'right',
    kinship: kin,
  };
}

export function makeIndependentWorldNode(options: {
  readonly starSeed: number;
  readonly worldId: string;
  readonly worldIndex: number;
}): DescentWorldNode {
  const ownLineage = wordHash(options.starSeed, options.worldIndex, 777);
  const kin = kinship(ownLineage, 0, 0);
  return {
    starSeed: options.starSeed,
    worldId: options.worldId,
    worldIndex: options.worldIndex,
    origin: 'independent-abiogenesis',
    lineageSeed: ownLineage,
    parentStarSeed: null,
    stepsFromOrigin: 0,
    seededAfterArrivalYears: 0,
    chirality: kin.hand > 0 ? 'left' : 'right',
    kinship: kin,
  };
}

export const sharedChemistryRelation = (first: DescentWorldNode, second: DescentWorldNode): number =>
  relation(first.kinship, second.kinship);

export function seededWorldsInSystem(options: {
  readonly host: StarHost;
  readonly outbreakOriginSeed: number;
  readonly parentStarSeed: number | null;
  readonly stepsFromOrigin: number;
  readonly hunterVisited: boolean;
  readonly quarryWorldIndex: number;
  readonly seedingProbability?: number;
  readonly lethalNitrogenBar?: number;
}): readonly DescentWorldNode[] {
  if (!options.hunterVisited) return [];
  const lethalBar = options.lethalNitrogenBar ?? DEFAULT_HUNTER_LETHAL_N2_BAR;
  const seedChance = options.seedingProbability ?? 0.12;
  const nodes: DescentWorldNode[] = [];

  options.host.worlds.forEach((world, worldIndex) => {
    if (worldIndex === options.quarryWorldIndex || !world.hasLiquidWater) return;
    const nitrogenDoseBar = lowerAirNitrogenBar(world);
    const predatorsKilledByNitrogen = survive(nitrogenDoseBar, lethalBar) < 0.05;
    if (!predatorsKilledByNitrogen) return;
    if (unitDraw(options.outbreakOriginSeed, options.host.starSeed, worldIndex, 9) >= seedChance) return;
    const delayYears = exponentialWait(400, options.outbreakOriginSeed, options.host.starSeed, worldIndex, 10);
    nodes.push(
      makePanspermiaWorldNode({
        outbreakOriginSeed: options.outbreakOriginSeed,
        starSeed: options.host.starSeed,
        parentStarSeed: options.parentStarSeed,
        worldId: world.id,
        worldIndex,
        stepsFromOrigin: options.stepsFromOrigin,
        seededAfterArrivalYears: delayYears,
      }),
    );
  });

  return nodes;
}
