import { emptyInventory, inventory, totalMass, type Inventory } from '../../../../universe/elements';
import type { InsideBodyInput, ShellZone } from '../records';
import { giantStructure } from './envelope';

function hHeEnvelopeInventory(): Inventory {
  const inv = emptyInventory();
  inv.H = 0.738;
  inv.He = 0.248;
  inv.C = 0.004;
  inv.O = 0.006;
  inv.N = 0.002;
  inv.Ne = 0.001;
  inv.rest = 0.001;
  return inv;
}

function iceMantleInventory(): Inventory {
  const inv = emptyInventory();
  inv.O = 0.61;
  inv.H = 0.14;
  inv.C = 0.16;
  inv.N = 0.09;
  return inv;
}

function rockCoreInventory(): Inventory {
  const inv = emptyInventory();
  inv.Fe = 0.34;
  inv.O = 0.30;
  inv.Si = 0.16;
  inv.Mg = 0.14;
  inv.Ni = 0.02;
  inv.Ca = 0.02;
  inv.Al = 0.02;
  return inv;
}

export function giantZones(input: InsideBodyInput, envelope: ReturnType<typeof giantStructure>) {
  const {
    meanRadiusM, isBrownDwarf, grid, deuteriumW, coreR, iceTopR, metallicTopR,
    superionicTopR, weatherDeckBottomR
  } = envelope;
  const envInv = input.elements && totalMass(input.elements) > 0 && input.elements.H > 0.4
    ? inventory(e => input.elements![e] / totalMass(input.elements!))
    : hHeEnvelopeInventory();
  const iceInv = iceMantleInventory();
  const coreInv = rockCoreInventory();

  const massBetween = (r0: number, r1: number): number => {
    const idxAt = (r: number) => Math.min(grid.count - 1, Math.max(0, Math.round((r / meanRadiusM) * (grid.count - 1))));
    return Math.max(0, (grid.enclosedMassKg[idxAt(r1)]! - grid.enclosedMassKg[idxAt(r0)]!) / input.massKg);
  };
  const meanRhoBetween = (r0: number, r1: number): number => {
    const vol = (4 * Math.PI / 3) * (r1 ** 3 - r0 ** 3);
    return vol > 0 ? (massBetween(r0, r1) * input.massKg) / vol : 1000;
  };

  const zones: ShellZone[] = [];
  const pushZone = (z: ShellZone) => {
    if (z.outerRadiusM > z.innerRadiusM + 1) zones.push(z);
  };

  pushZone({
    name: 'Heavy-element core',
    innerRadiusM: 0,
    outerRadiusM: coreR,
    massShare: massBetween(0, coreR),
    matter: 'silicate-perovskite',
    phase: 'solid',
    convection: 'conductive',
    burning: isBrownDwarf && deuteriumW > 0 ? 'deuterium' : 'none',
    meanDensityKgM3: meanRhoBetween(0, coreR),
    electricalConductivitySm: 2e4,
    elements: coreInv,
  });

  if (iceTopR > coreR + 1000) {
    if (superionicTopR > coreR + 1000) {
      pushZone({
        name: 'Superionic ice mantle',
        innerRadiusM: coreR,
        outerRadiusM: superionicTopR,
        massShare: massBetween(coreR, superionicTopR),
        matter: 'high-pressure-ice',
        mineral: 'superionic-ice',
        phase: 'solid',
        convection: 'convective',
        burning: 'none',
        meanDensityKgM3: meanRhoBetween(coreR, superionicTopR),
        // source: Millot et al. 2018 Nature Phys. 14, 297 superionic water ionic conductivity ~1e3-1e4 S/m
        electricalConductivitySm: 3e3,
        elements: iceInv,
      });
    }
    const ionicBottom = Math.max(coreR, superionicTopR);
    if (iceTopR > ionicBottom + 1000) {
      pushZone({
        name: 'Ionic water-ammonia ocean',
        innerRadiusM: ionicBottom,
        outerRadiusM: iceTopR,
        massShare: massBetween(ionicBottom, iceTopR),
        matter: 'water-ocean',
        mineral: 'ionic-water',
        phase: 'supercritical',
        convection: 'convective',
        burning: 'none',
        meanDensityKgM3: meanRhoBetween(ionicBottom, iceTopR),
        // source: Nellis et al. 1988 Science 240, 779 ionic fluid water electrical conductivity ~2000 S/m
        electricalConductivitySm: 2e3,
        elements: iceInv,
      });
    }
  }

  let molBottomR = iceTopR;
  if (metallicTopR > iceTopR + 1000) {
    pushZone({
      name: 'Metallic hydrogen envelope',
      innerRadiusM: iceTopR,
      outerRadiusM: metallicTopR,
      massShare: massBetween(iceTopR, metallicTopR),
      matter: 'metallic-hydrogen',
      phase: 'metallic-fluid',
      convection: 'convective',
      burning: isBrownDwarf && deuteriumW > 0 ? 'deuterium' : 'none',
      meanDensityKgM3: meanRhoBetween(iceTopR, metallicTopR),
      // source: French et al. 2012 ApJS 202, 5 Jovian metallic hydrogen conductivity ~2e5 S/m
      electricalConductivitySm: 2e5,
      elements: envInv,
    });
    molBottomR = metallicTopR;
  }

  if (weatherDeckBottomR > molBottomR + 500) {
    pushZone({
      name: 'Molecular hydrogen envelope',
      innerRadiusM: molBottomR,
      outerRadiusM: weatherDeckBottomR,
      massShare: massBetween(molBottomR, weatherDeckBottomR),
      matter: 'molecular-hydrogen',
      phase: 'supercritical',
      convection: 'convective',
      burning: 'none',
      meanDensityKgM3: meanRhoBetween(molBottomR, weatherDeckBottomR),
      electricalConductivitySm: 1,
      elements: envInv,
    });
  }

  pushZone({
    name: 'Cloud and weather decks',
    innerRadiusM: Math.max(molBottomR, weatherDeckBottomR),
    outerRadiusM: meanRadiusM,
    massShare: massBetween(Math.max(molBottomR, weatherDeckBottomR), meanRadiusM),
    matter: 'cloud-deck',
    phase: 'gas',
    convection: 'advective-jet',
    burning: 'none',
    meanDensityKgM3: meanRhoBetween(Math.max(molBottomR, weatherDeckBottomR), meanRadiusM),
    electricalConductivitySm: 1e-8,
    elements: envInv,
  });
  return { meanRhoBetween, zones };
}
