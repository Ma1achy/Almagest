import type { Inventory } from '../../../universe/elements';
import { clamp, noise, smooth } from '../terrain/noise';
import type { CrustPlace, PlateEdge } from '../planet-sites/living/gives';
import { blendMixes, inventoryOfMix, type MineralMix, type TraceElements } from './catalogue';
import type { BodyRegime } from './world-profile';

export interface CrustActivity {
  readonly edge: PlateEdge;
  readonly edgeProximity: number;
  readonly spreading: number;
  readonly convergent: number;
  readonly sliding: number;
  readonly vent: number;
  readonly youngFloor: number;
  readonly oldFloor: number;
  readonly heatFactor: number;
  readonly volcanicWeight: number;
  readonly tectonicStrain: number;
}

// source: plate-boundary metallogenic belt half-width ~350-450 km (Sillitoe 2010; Groves & Bierlein 2007)
const BELT_HALF_WIDTH_M = 420e3;

export function crustActivity(crust: CrustPlace, cellM = 0): CrustActivity {
  const reachM = Math.max(BELT_HALF_WIDTH_M, cellM * 0.75);
  const edgeProximity = crust.edge === 'none' ? 0 : smooth(reachM, 0, crust.edgeM);
  const spreading = crust.edge === 'spreading' ? edgeProximity : 0;
  const convergent = crust.edge === 'meeting' || crust.edge === 'sinking' ? edgeProximity : 0;
  const sliding = crust.edge === 'sliding' ? edgeProximity : 0;
  const vent = crust.nearVent ? 1 : 0;
  const youngFloor = smooth(120, 5, crust.crustMyr);
  const oldFloor = smooth(150, 900, crust.crustMyr);
  // source: Earth mean continental/oceanic heat flow ~0.092 W/m^2 (Turcotte & Schubert 2002)
  const heatFactor = clamp(crust.heatWm2 / 0.092, 0, 3);
  const volcanicWeight = clamp(
    0.08 + 0.78 * vent + 0.52 * spreading + 0.44 * convergent + 0.16 * smooth(0.10, 0.42, crust.heatWm2),
    0,
    1,
  );
  const tectonicStrain = clamp(
    0.10 + 0.76 * convergent + 0.56 * sliding + 0.44 * spreading + 0.24 * vent,
    0,
    1,
  );
  return {
    edge: crust.edge,
    edgeProximity,
    spreading,
    convergent,
    sliding,
    vent,
    youngFloor,
    oldFloor,
    heatFactor,
    volcanicWeight,
    tectonicStrain,
  };
}

// source: multi-scale ore-belt, ridge/hill and outcrop length scales (150 km belt, 18 km hill, 2 km open lode)
const OUTCROP_SCALES_M = [150e3, 18e3, 2e3] as const;

export function outcropConcentration(
  seed: number,
  dir: readonly [number, number, number],
  radiusM: number,
  cellM?: number,
): { readonly factor: number; readonly outcrop: number } {
  const safeCellM = cellM && cellM > 0 ? cellM : 50e3;
  const safeR = Math.max(radiusM, 1e3);
  const x = dir[0], y = dir[1], z = dir[2];
  const sampleAt = (scaleM: number, offset: number) => {
    const freq = clamp(safeR / scaleM, 2, 16000);
    return noise(x * freq, y * freq, z * freq, seed + offset);
  };
  const wBelt = smooth(2.5 * OUTCROP_SCALES_M[0], 0.35 * OUTCROP_SCALES_M[0], safeCellM);
  const wHill = smooth(2.5 * OUTCROP_SCALES_M[1], 0.35 * OUTCROP_SCALES_M[1], safeCellM);
  const wLode = smooth(2.5 * OUTCROP_SCALES_M[2], 0.35 * OUTCROP_SCALES_M[2], safeCellM);
  const belt = smooth(0.05, 0.75, sampleAt(OUTCROP_SCALES_M[0], 131));
  const hill = smooth(0.10, 0.80, sampleAt(OUTCROP_SCALES_M[1], 263));
  const lode = smooth(0.15, 0.85, sampleAt(OUTCROP_SCALES_M[2], 521));
  const factor = clamp(0.45 + 0.35 * wBelt * belt + 0.45 * wHill * hill + 0.55 * wLode * lode, 0.35, 1.80);
  const outcrop = clamp(0.5 * wHill * hill + 0.5 * wLode * lode, 0, 1);
  return { factor, outcrop };
}

export interface OreEnrichmentInput {
  readonly crust: CrustPlace;
  readonly activity: CrustActivity;
  readonly crustInventory: Inventory;
  readonly seaSulphur?: number;
  readonly traces: TraceElements;
  readonly regime: BodyRegime;
  readonly seed: number;
  readonly dir: readonly [number, number, number];
  readonly radiusM: number;
  readonly cellM?: number;
  readonly liquidWater: boolean;
  readonly oxidized: boolean;
}

export interface OreEnrichmentResult {
  readonly minerals: MineralMix;
  readonly elements: Inventory;
  readonly outcrop: number;
  readonly causes: readonly string[];
}

export function enrichCrustOres(
  minerals: MineralMix,
  elements: Inventory,
  input: OreEnrichmentInput,
): OreEnrichmentResult {
  const { crust, activity, crustInventory, traces, regime, seed, dir, radiusM, cellM, liquidWater, oxidized } = input;
  if (regime === 'gas-giant' || regime === 'ice-giant' || regime === 'icy-world' || regime === 'comet') {
    return { minerals, elements, outcrop: 0, causes: [] };
  }

  const { factor, outcrop } = outcropConcentration(seed, dir, radiusM, cellM);
  const added: MineralMix = {};
  const causes: string[] = [];

  const feAvailable = crustInventory.Fe > 0 && crustInventory.O > 0;
  const feSupply = feAvailable ? clamp(crustInventory.Fe / 0.04, 0, 1.5) : 0;

  if (feSupply > 0) {
    const magmaticIron = (0.20 * activity.convergent + 0.18 * activity.vent + 0.07 * activity.sliding)
      * (0.75 + 0.25 * clamp(activity.heatFactor, 0.4, 2));
    const ridgeIron = (0.14 * activity.spreading + 0.12 * activity.vent * (crust.continental ? 0 : 1))
      * (liquidWater ? 1.2 : 0.7);
    const cratonIron = crust.continental
      ? 0.18 * activity.oldFloor * (oxidized ? 1.15 : 0.65)
      : 0;
    const rawIron = (magmaticIron + ridgeIron + cratonIron) * feSupply * factor;
    const ironShare = clamp(rawIron, 0, 0.52);
    if (ironShare > 0.015) {
      const haemShare = oxidized || cratonIron > magmaticIron ? 0.68 : 0.28;
      added.haematite = (added.haematite ?? 0) + ironShare * haemShare;
      added.magnetite = (added.magnetite ?? 0) + ironShare * (1 - haemShare);
      if (activity.convergent > 0.25) causes.push('iron-oxide concentrated along convergent plate edge');
      else if (activity.vent > 0.5) causes.push('iron-oxide concentrated by volcanic vent');
      else if (activity.spreading > 0.25) causes.push('hydrothermal iron-oxide along spreading ridge');
      else if (cratonIron > 0.04) causes.push(`ancient cratonic iron-oxide horizon (${Math.round(crust.crustMyr)} Myr crust)`);
    }
  }

  // source: Rudnick & Gao (2003) bulk crustal sulphur ~7e-4 mass share; hydrothermal vents also reduce seawater sulphate
  const availableS = crustInventory.S + (liquidWater ? (input.seaSulphur ?? 0) : 0);
  const sSupply = crustInventory.Fe > 0 && availableS > 0
    ? clamp(Math.min(availableS / 8e-4, crustInventory.Fe / 0.03), 0, 1.5)
    : 0;
  if (sSupply > 0) {
    const hydroDrive = (0.16 * activity.vent + 0.15 * activity.spreading + 0.11 * activity.convergent + 0.08 * activity.sliding)
      * (liquidWater ? 1.25 : 0.6);
    const sulphideShare = clamp(hydroDrive * sSupply * factor, 0, 0.24);
    if (sulphideShare > 0.01) {
      if (liquidWater || oxidized) added.pyrite = (added.pyrite ?? 0) + sulphideShare;
      else added.troilite = (added.troilite ?? 0) + sulphideShare;
      if (activity.spreading > 0.25 || activity.vent > 0.5) causes.push('hydrothermal sulphide along vent or spreading ridge');
      else if (activity.sliding > 0.25) causes.push('sulphide veins along sliding plate fault');
    }
  }

  if (feSupply > 0 && traces.Ti > 1e-4) {
    const tiDrive = (0.10 * activity.vent + 0.08 * activity.spreading) * (0.4 + 0.6 * activity.youngFloor);
    const ilmeniteShare = clamp(tiDrive * clamp(traces.Ti / 0.004, 0, 1.5) * factor, 0, 0.18);
    if (ilmeniteShare > 0.01) added.ilmenite = (added.ilmenite ?? 0) + ilmeniteShare;
  }

  const totalAdded = Object.values(added).reduce((sum, v) => sum + (v ?? 0), 0);
  if (!(totalAdded > 0)) return { minerals, elements, outcrop, causes };

  const cap = Math.min(0.62, totalAdded);
  const scale = cap / totalAdded;
  const oreMix: MineralMix = {};
  for (const [k, v] of Object.entries(added)) {
    if (v && v > 0) oreMix[k as keyof MineralMix] = v * scale;
  }
  const blendedMinerals = blendMixes([minerals, 1 - cap], [oreMix, cap]);
  const oreElements = inventoryOfMix(oreMix);
  const blendedElements = { ...elements };
  for (const el of Object.keys(blendedElements) as (keyof Inventory)[]) {
    blendedElements[el] = elements[el] * (1 - cap) + oreElements[el] * cap;
  }
  if (outcrop > 0.55 && cap >= 0.10) causes.push('ore stands open at hill outcrop');

  return { minerals: blendedMinerals, elements: blendedElements, outcrop, causes };
}
