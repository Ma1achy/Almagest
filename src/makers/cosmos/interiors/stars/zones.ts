import { emptyInventory, inventory, totalMass, type Inventory } from '../../../../universe/elements';
import type { InsideBodyInput, NuclearReaction, ShellZone } from '../records';
import { stellarStructure } from './structure';

function burnedInventory(birth: Inventory, hDepletion01: number, cnoCatalyzed: boolean, tripleAlphaShare01 = 0): Inventory {
  const dH = birth.H * Math.min(1, Math.max(0, hDepletion01));
  const afterH = emptyInventory();
  for (const key of Object.keys(birth) as (keyof Inventory)[]) afterH[key] = birth[key];
  afterH.H = Math.max(0, birth.H - dH);
  afterH.He = birth.He + dH;

  if (cnoCatalyzed && hDepletion01 > 0.02) {
    // source: Kippenhahn, Weigert & Weiss 2012 ch. 18.5 CNO cycle converts ~95% of C and part of O into N-14 equilibrium
    const cToN = afterH.C * 0.88 * Math.min(1, hDepletion01 * 4);
    const oToN = afterH.O * 0.35 * Math.min(1, hDepletion01 * 2);
    afterH.C -= cToN;
    afterH.O -= oToN;
    afterH.N += cToN + oToN;
  }

  if (tripleAlphaShare01 > 0) {
    // source: Salpeter 1952 ApJ 115, 326 triple-alpha and C12(alpha,gamma)O16 converting He into ~40% C + 60% O
    const dHe = afterH.He * Math.min(1, Math.max(0, tripleAlphaShare01));
    afterH.He -= dHe;
    afterH.C += 0.42 * dHe;
    afterH.O += 0.58 * dHe;
  }

  const sum = totalMass(afterH);
  return sum > 0 ? inventory(e => afterH[e] / sum) : birth;
}

export function stellarZones(input: InsideBodyInput, structure: ReturnType<typeof stellarStructure>) {
  const {
    massSun, msFit, msLifeGyr, meanRadiusM, radiusSun, isEvolvedGiant,
    ageFractionMs, birthInv, fullyConvective, upperMainSequence, massBetween,
    rhoBetween
  } = structure;
  const zones: ShellZone[] = [];
  let dynamoInnerM = 0;
  let dynamoOuterM = 0;
  let coreBurnEndM = 0;
  let shellBurnRangeM: readonly [number, number] | null = null;

  if (isEvolvedGiant) {
    const postMsShare = Math.min(1, Math.max(0, (input.ageGyr - msLifeGyr) / Math.max(1e-4, 0.12 * msLifeGyr)));
    const rCore = Math.max(0.008, Math.min(0.06, 0.03 * (msFit.radius / radiusSun) * 6)) * meanRadiusM;
    const rShell = Math.min(0.14 * meanRadiusM, rCore * 2.1);
    const massiveTripleAlpha = massSun >= 8 && postMsShare > 0.55;
    const heBurning = postMsShare > 0.25 || radiusSun > 8;
    const coreReaction: NuclearReaction = massiveTripleAlpha ? 'carbon-oxygen-shell' : heBurning ? 'triple-alpha' : 'none';
    const coreInv = burnedInventory(birthInv, 1, true, heBurning ? Math.min(0.95, 0.3 + 0.7 * postMsShare) : 0);
    const shellInv = burnedInventory(birthInv, 0.65, true, 0);
    const envInv = burnedInventory(birthInv, 0.04, true, 0);

    zones.push(
      {
        name: heBurning ? 'Helium-burning core' : 'Inert helium core',
        innerRadiusM: 0,
        outerRadiusM: rCore,
        massShare: massBetween(0, rCore),
        matter: 'helium-core',
        phase: heBurning ? 'plasma' : 'degenerate',
        convection: heBurning ? 'convective' : 'conductive',
        burning: coreReaction,
        meanDensityKgM3: rhoBetween(0, rCore),
        electricalConductivitySm: 1e8,
        elements: coreInv,
      },
      {
        name: 'Hydrogen-burning shell',
        innerRadiusM: rCore,
        outerRadiusM: rShell,
        massShare: massBetween(rCore, rShell),
        matter: 'hydrogen-plasma',
        phase: 'plasma',
        convection: 'radiative',
        burning: 'cno-cycle',
        meanDensityKgM3: rhoBetween(rCore, rShell),
        electricalConductivitySm: 5e6,
        elements: shellInv,
      },
      {
        name: 'Deep convective envelope',
        innerRadiusM: rShell,
        outerRadiusM: meanRadiusM,
        massShare: massBetween(rShell, meanRadiusM),
        matter: 'hydrogen-plasma',
        phase: 'plasma',
        convection: 'convective',
        burning: 'none',
        meanDensityKgM3: rhoBetween(rShell, meanRadiusM),
        electricalConductivitySm: 2e4,
        elements: envInv,
      },
    );
    dynamoInnerM = rShell;
    dynamoOuterM = meanRadiusM;
    coreBurnEndM = heBurning ? rCore : 0;
    shellBurnRangeM = [rCore, rShell];
  } else if (fullyConvective) {
    const mixedInv = burnedInventory(birthInv, 0.35 * ageFractionMs, false, 0);
    const rBurn = 0.28 * meanRadiusM;
    zones.push(
      {
        name: 'Convective burning core',
        innerRadiusM: 0,
        outerRadiusM: rBurn,
        massShare: massBetween(0, rBurn),
        matter: 'hydrogen-plasma',
        phase: 'plasma',
        convection: 'convective',
        burning: 'pp-chain',
        meanDensityKgM3: rhoBetween(0, rBurn),
        electricalConductivitySm: 2e6,
        elements: mixedInv,
      },
      {
        name: 'Convective envelope',
        innerRadiusM: rBurn,
        outerRadiusM: meanRadiusM,
        massShare: massBetween(rBurn, meanRadiusM),
        matter: 'hydrogen-plasma',
        phase: 'plasma',
        convection: 'convective',
        burning: 'none',
        meanDensityKgM3: rhoBetween(rBurn, meanRadiusM),
        electricalConductivitySm: 5e4,
        elements: mixedInv,
      },
    );
    dynamoInnerM = 0;
    dynamoOuterM = meanRadiusM;
    coreBurnEndM = rBurn;
  } else if (upperMainSequence) {
    // source: Kippenhahn et al. 2012 convective CNO core grows from ~0.16 R at 1.3 M_sun to ~0.36 R in O stars
    const rCore = Math.min(0.38, 0.14 + 0.08 * Math.log10(massSun)) * meanRadiusM;
    const coreInv = burnedInventory(birthInv, 0.92 * ageFractionMs, true, 0);
    zones.push(
      {
        name: 'Convective CNO core',
        innerRadiusM: 0,
        outerRadiusM: rCore,
        massShare: massBetween(0, rCore),
        matter: 'hydrogen-plasma',
        phase: 'plasma',
        convection: 'convective',
        burning: 'cno-cycle',
        meanDensityKgM3: rhoBetween(0, rCore),
        electricalConductivitySm: 1e7,
        elements: coreInv,
      },
      {
        name: 'Radiative envelope',
        innerRadiusM: rCore,
        outerRadiusM: meanRadiusM,
        massShare: massBetween(rCore, meanRadiusM),
        matter: 'hydrogen-plasma',
        phase: 'plasma',
        convection: 'radiative',
        burning: 'none',
        meanDensityKgM3: rhoBetween(rCore, meanRadiusM),
        electricalConductivitySm: 2e5,
        elements: birthInv,
      },
    );
    dynamoInnerM = 0;
    dynamoOuterM = rCore;
    coreBurnEndM = rCore;
  } else {
    // source: Bahcall, Serenelli & Basu 2005 ApJL 621, L85 solar radiative core <0.25 R, tachocline / convection zone at 0.713 R
    const rCore = 0.25 * meanRadiusM;
    const czBaseShare = Math.min(0.985, Math.max(0.45, 0.713 + 0.30 * (massSun - 1)));
    const rCz = czBaseShare * meanRadiusM;
    const cnoDominant = massSun > 1.12;
    const coreInv = burnedInventory(birthInv, 0.92 * ageFractionMs, cnoDominant, 0);

    zones.push(
      {
        name: 'Nuclear-burning core',
        innerRadiusM: 0,
        outerRadiusM: rCore,
        massShare: massBetween(0, rCore),
        matter: 'hydrogen-plasma',
        phase: 'plasma',
        convection: 'radiative',
        burning: cnoDominant ? 'cno-cycle' : 'pp-chain',
        meanDensityKgM3: rhoBetween(0, rCore),
        electricalConductivitySm: 8e6,
        elements: coreInv,
      },
      {
        name: 'Radiative zone',
        innerRadiusM: rCore,
        outerRadiusM: rCz,
        massShare: massBetween(rCore, rCz),
        matter: 'hydrogen-plasma',
        phase: 'plasma',
        convection: 'radiative',
        burning: 'none',
        meanDensityKgM3: rhoBetween(rCore, rCz),
        electricalConductivitySm: 1.5e6,
        elements: birthInv,
      },
      {
        name: 'Convective envelope',
        innerRadiusM: rCz,
        outerRadiusM: meanRadiusM,
        massShare: massBetween(rCz, meanRadiusM),
        matter: 'hydrogen-plasma',
        phase: 'plasma',
        convection: 'convective',
        burning: 'none',
        meanDensityKgM3: rhoBetween(rCz, meanRadiusM),
        electricalConductivitySm: 6e4,
        elements: birthInv,
      },
    );
    dynamoInnerM = rCz;
    dynamoOuterM = meanRadiusM;
    coreBurnEndM = rCore;
  }
  return { zones, dynamoInnerM, dynamoOuterM, coreBurnEndM, shellBurnRangeM };
}
