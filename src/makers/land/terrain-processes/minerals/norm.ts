import { failed, succeeded, type Result } from '../../../../core/result';
import { atomicMassU, totalMass, type Inventory } from '../../../../universe/elements';
import { SOLAR } from '../../../../universe/time/solar';
import { blendMixes, normalizeMix, type MineralMix } from './catalogue';

// source: IUPAC molecular weights of rock-forming oxides and sulphide sulphur
export const OXIDE_MOLAR_G = {
  SiO2: 60.084, TiO2: 79.866, Al2O3: 101.961, FeO: 71.844, MgO: 40.304,
  CaO: 56.077, Na2O: 61.979, K2O: 94.196, P2O5: 141.945, S: 32.06,
} as const;

export type OxideKey = keyof typeof OXIDE_MOLAR_G;
export const OXIDE_KEYS = Object.keys(OXIDE_MOLAR_G) as OxideKey[];

export type OxideRock = Partial<Record<OxideKey, number>> & {
  ThPpm?: number;
  UPpm?: number;
  graphiteWt?: number;
  metalWt?: number;
  haliteWt?: number;
};

export type NormError =
  | { readonly kind: 'empty-rock' }
  | { readonly kind: 'invalid-melt-fraction'; readonly meltFraction: number }
  | { readonly kind: 'negative-age'; readonly ageGyr: number };

// source: Asplund, Amarsi & Grevesse (2021) solar ratios in src/universe/time/solar.ts (K=19, Ti=22, P=15)
// source: and Lodders (2003) CI chondrite Th/Ca and U/Ca mass ratios; half-lives Th-232 14.05 Gyr, U-238 4.468 Gyr.
const SOLAR_K_PER_NA = 10 ** (SOLAR[18]! - SOLAR[10]!) * 39.098 / 22.990;
const SOLAR_TI_PER_CA = 10 ** (SOLAR[21]! - SOLAR[19]!) * 47.867 / 40.078;
const SOLAR_P_PER_SI = 10 ** (SOLAR[14]! - SOLAR[13]!) * 30.974 / 28.085;
const INITIAL_TH_PER_CA = 3.2e-6;
const INITIAL_U_PER_CA = 9.0e-7;
const TH_HALF_LIFE_GYR = 14.05;
const U_HALF_LIFE_GYR = 4.468;

export function scaleOxides(rock: OxideRock): OxideRock {
  let sum = 0;
  for (const key of OXIDE_KEYS) sum += Math.max(0, rock[key] ?? 0);
  if (!(sum > 0)) return { ThPpm: rock.ThPpm, UPpm: rock.UPpm };
  const scaled: OxideRock = {
    ThPpm: rock.ThPpm,
    UPpm: rock.UPpm,
    graphiteWt: rock.graphiteWt,
    metalWt: rock.metalWt,
    haliteWt: rock.haliteWt,
  };
  for (const key of OXIDE_KEYS) scaled[key] = Math.max(0, rock[key] ?? 0) * 100 / sum;
  return scaled;
}

// source: planet-elements/crust.ts (cloud/planet-elements 3ae538810) CIPW-style normative mineral assignment, extended with apatite,
// source: optional free metal, halite and graphite while conserving every oxide atom.
export function normativeMinerals(rock: OxideRock): MineralMix {
  const mol = {} as Record<OxideKey, number>;
  for (const key of OXIDE_KEYS) mol[key] = Math.max(0, rock[key] ?? 0) / OXIDE_MOLAR_G[key];
  const mix: MineralMix = {};

  const feS = Math.min(mol.S, mol.FeO * 0.8);
  mix.troilite = feS * 87.905;
  mol.FeO -= feS;
  mol.S -= feS;

  const caS = Math.min(mol.S, mol.CaO * 0.4);
  mix.oldhamite = caS * 72.138;
  mol.CaO -= caS;
  mol.S -= caS;

  const mgS = Math.min(mol.S, mol.MgO);
  mix.niningerite = mgS * 56.365;
  mol.MgO -= mgS;
  mol.S -= mgS;

  if (mol.S > 0) mix.sulphur = mol.S * 32.06;

  // source: Ca5(PO4)3(OH) apatite consumes 10/3 CaO per P2O5
  const apatiteUnits = Math.min(mol.P2O5 / 1.5, mol.CaO / 5);
  if (apatiteUnits > 0) {
    mix.apatite = apatiteUnits * 502.31;
    mol.P2O5 -= 1.5 * apatiteUnits;
    mol.CaO -= 5 * apatiteUnits;
  }

  const ilm = Math.min(mol.TiO2, mol.FeO);
  mix.ilmenite = ilm * 151.71;
  mol.FeO -= ilm;
  mol.TiO2 -= ilm;
  if (mol.TiO2 > 0) mol.SiO2 += mol.TiO2 * OXIDE_MOLAR_G.TiO2 / OXIDE_MOLAR_G.SiO2;

  const orth = Math.min(mol.K2O, mol.Al2O3);
  mix.orthoclase = 2 * orth * 278.33;
  mol.Al2O3 -= orth;
  mol.SiO2 -= 6 * orth;

  const alb = Math.min(mol.Na2O, mol.Al2O3);
  mix.albite = 2 * alb * 262.22;
  mol.Al2O3 -= alb;
  mol.SiO2 -= 6 * alb;

  const anor = Math.min(mol.CaO, mol.Al2O3);
  mix.anorthite = anor * 278.21;
  mol.CaO -= anor;
  mol.Al2O3 -= anor;
  mol.SiO2 -= 2 * anor;

  if (mol.Al2O3 > 0) {
    const spin = Math.min(mol.Al2O3, mol.MgO);
    mix.spinel = spin * 142.265;
    mol.MgO -= spin;
    mol.Al2O3 -= spin;
  }

  const mafic = mol.MgO + mol.FeO;
  const mgFraction = mafic > 0 ? mol.MgO / mafic : 1;
  let diop = Math.min(mol.CaO, mafic);
  let hyper = mafic - diop;
  let silica = mol.SiO2 - 2 * diop;
  if (silica < hyper / 2) {
    const shortage = hyper / 2 - silica;
    const shift = Math.min(diop, shortage / 1.5);
    diop -= shift;
    hyper += shift;
    silica += 2 * shift;
  }
  const olivine = Math.max(0, Math.min(hyper, 2 * (hyper - silica))) / 2;
  const pyroxene = Math.max(0, hyper - 2 * olivine);
  const quartz = Math.max(0, silica - pyroxene - olivine);

  mix.diopside = diop * mgFraction * 216.55;
  mix.hedenbergite = diop * (1 - mgFraction) * 248.09;
  mix.enstatite = pyroxene * mgFraction * 100.39;
  mix.ferrosilite = pyroxene * (1 - mgFraction) * 131.93;
  mix.forsterite = olivine * mgFraction * 140.69;
  mix.fayalite = olivine * (1 - mgFraction) * 203.77;
  mix.quartz = quartz * OXIDE_MOLAR_G.SiO2;

  const baseSum = Object.values(mix).reduce((sum, value) => sum + (value ?? 0), 0);
  if (baseSum > 0) {
    if ((rock.ThPpm ?? 0) > 0) mix.thoria = rock.ThPpm! * 1e-6 * 1.138 * baseSum;
    if ((rock.UPpm ?? 0) > 0) mix.urania = rock.UPpm! * 1e-6 * 1.134 * baseSum;
    if ((rock.graphiteWt ?? 0) > 0) mix.graphite = rock.graphiteWt! * 0.01 * baseSum;
    if ((rock.metalWt ?? 0) > 0) mix.kamacite = rock.metalWt! * 0.01 * baseSum;
    if ((rock.haliteWt ?? 0) > 0) mix.halite = rock.haliteWt! * 0.01 * baseSum;
  }
  return normalizeMix(mix);
}

// source: planet-elements/crust.ts (cloud/planet-elements 3ae538810) bulk partition coefficients D for dry low-pressure partial melting
const BULK_PARTITION: Record<OxideKey, number> = {
  SiO2: 0.93, TiO2: 0.05, Al2O3: 0.13, FeO: 0.86, MgO: 4.6,
  CaO: 0.13, Na2O: 0.05, K2O: 0.005, P2O5: 0.02, S: 0.5,
};

export function batchMelt(mantle: OxideRock, meltFraction: number): Result<OxideRock, NormError> {
  if (!(meltFraction > 0 && meltFraction <= 1)) return failed({ kind: 'invalid-melt-fraction', meltFraction });
  const scaled = scaleOxides(mantle);
  const sum = OXIDE_KEYS.reduce((total, key) => total + (scaled[key] ?? 0), 0);
  if (!(sum > 0)) return failed({ kind: 'empty-rock' });
  const meltOxides: OxideRock = {};
  for (const key of OXIDE_KEYS) {
    const partition = key === 'MgO' ? Math.max(1.2, 5.2 - 9 * meltFraction) : BULK_PARTITION[key];
    meltOxides[key] = (scaled[key] ?? 0) / (partition + meltFraction * (1 - partition));
  }
  const result = scaleOxides(meltOxides);
  result.ThPpm = (mantle.ThPpm ?? 0) / (0.002 + meltFraction * 0.998);
  result.UPpm = (mantle.UPpm ?? 0) / (0.002 + meltFraction * 0.998);
  return succeeded(result);
}

// source: exact mass balance C_residue = (C_mantle - F * C_melt) / (1 - F)
export function meltResidue(mantle: OxideRock, meltRock: OxideRock, meltFraction: number): OxideRock {
  if (meltFraction >= 0.999) return scaleOxides(mantle);
  const scaledMantle = scaleOxides(mantle);
  const scaledMelt = scaleOxides(meltRock);
  const residue: OxideRock = {};
  const remain = 1 - meltFraction;
  for (const key of OXIDE_KEYS) {
    residue[key] = Math.max(0, ((scaledMantle[key] ?? 0) - meltFraction * (scaledMelt[key] ?? 0)) / remain);
  }
  const result = scaleOxides(residue);
  result.ThPpm = Math.max(0, ((mantle.ThPpm ?? 0) - meltFraction * (meltRock.ThPpm ?? 0)) / remain);
  result.UPpm = Math.max(0, ((mantle.UPpm ?? 0) - meltFraction * (meltRock.UPpm ?? 0)) / remain);
  return result;
}

export interface InventoryOxides {
  readonly rock: OxideRock;
  readonly waterShare: number;
  readonly carbonShare: number;
  readonly metalShare: number;
  readonly haliteShare: number;
  readonly sulphurShare: number;
  readonly redoxRatio: number;
}

export function oxidesFromInventory(inventory: Inventory, ageGyr: number): Result<InventoryOxides, NormError> {
  if (!(ageGyr >= 0) || !Number.isFinite(ageGyr)) return failed({ kind: 'negative-age', ageGyr });
  const total = totalMass(inventory);
  if (!(total > 0)) return failed({ kind: 'empty-rock' });
  const share = (key: keyof Inventory) => Math.max(0, inventory[key]) / total;

  const cl = share('Cl');
  const naRaw = share('Na');
  const haliteNa = Math.min(naRaw, cl * atomicMassU.Na / atomicMassU.Cl);
  const haliteShare = haliteNa + haliteNa * atomicMassU.Cl / atomicMassU.Na;
  const naSilicate = Math.max(0, naRaw - haliteNa);

  const rest = share('rest');
  const kMass = Math.min(rest * 0.35, naSilicate * SOLAR_K_PER_NA + rest * 0.08);
  const tiMass = Math.min(rest * 0.35, share('Ca') * SOLAR_TI_PER_CA + rest * 0.05);
  const pMass = Math.min(rest * 0.25, share('Si') * SOLAR_P_PER_SI + rest * 0.04);

  const thDecay = 0.5 ** (ageGyr / TH_HALF_LIFE_GYR);
  const uDecay = 0.5 ** (ageGyr / U_HALF_LIFE_GYR);
  const thPpm = Math.max(0, (share('Ca') * INITIAL_TH_PER_CA + rest * 2e-5) * 1e6 * thDecay);
  const uPpm = Math.max(0, (share('Ca') * INITIAL_U_PER_CA + rest * 6e-6) * 1e6 * uDecay);

  const si = share('Si');
  const al = share('Al');
  const mg = share('Mg');
  const ca = share('Ca');
  const fe = share('Fe');
  const ni = share('Ni');
  const s = share('S');
  const c = share('C');
  const h = share('H');
  const o = share('O');

  const oxideNeedMol = 2 * si / atomicMassU.Si + 1.5 * al / atomicMassU.Al
    + mg / atomicMassU.Mg + ca / atomicMassU.Ca + 0.5 * naSilicate / atomicMassU.Na
    + 0.5 * kMass / 39.098 + 2 * tiMass / 47.867 + 2.5 * pMass / 30.974;
  const feOxideNeedMol = fe / atomicMassU.Fe;
  const availableOMol = o / atomicMassU.O;
  const redoxRatio = (oxideNeedMol + feOxideNeedMol) > 0
    ? Math.min(2, availableOMol / (oxideNeedMol + feOxideNeedMol)) : 0;

  const feOxidisedShare = feOxideNeedMol > 0
    ? Math.min(1, Math.max(0, (availableOMol - oxideNeedMol) / feOxideNeedMol)) : 0;
  const feInOxide = fe * feOxidisedShare;
  const metalShare = Math.max(0, fe - feInOxide) + ni;
  const spareOMol = Math.max(0, availableOMol - oxideNeedMol - feInOxide / atomicMassU.Fe);
  const waterMol = Math.min(spareOMol, h / (2 * atomicMassU.H));
  const waterShare = waterMol * (2 * atomicMassU.H + atomicMassU.O);

  const oxide: OxideRock = {
    SiO2: si * OXIDE_MOLAR_G.SiO2 / atomicMassU.Si,
    TiO2: tiMass * OXIDE_MOLAR_G.TiO2 / 47.867,
    Al2O3: al * OXIDE_MOLAR_G.Al2O3 / (2 * atomicMassU.Al),
    FeO: feInOxide * OXIDE_MOLAR_G.FeO / atomicMassU.Fe,
    MgO: mg * OXIDE_MOLAR_G.MgO / atomicMassU.Mg,
    CaO: ca * OXIDE_MOLAR_G.CaO / atomicMassU.Ca,
    Na2O: naSilicate * OXIDE_MOLAR_G.Na2O / (2 * atomicMassU.Na),
    K2O: kMass * OXIDE_MOLAR_G.K2O / (2 * 39.098),
    P2O5: pMass * OXIDE_MOLAR_G.P2O5 / (2 * 30.974),
    S: s,
    ThPpm: thPpm,
    UPpm: uPpm,
    graphiteWt: c * 100,
    metalWt: metalShare * 100,
    haliteWt: haliteShare * 100,
  };

  return succeeded({
    rock: scaleOxides(oxide),
    waterShare,
    carbonShare: c,
    metalShare,
    haliteShare,
    sulphurShare: s,
    redoxRatio,
  });
}

export interface BulkChemistry {
  readonly massEarth: number;
  readonly silicate: OxideRock;
  readonly metalShare: number;
  readonly carbonShare: number;
  readonly waterShare: number;
}

export interface CrustLithologies {
  readonly firstCrust: 'plagioclase' | 'graphite' | 'none';
  readonly basaltLow: MineralMix;
  readonly basaltHigh: MineralMix;
  readonly felsic: MineralMix;
  readonly upperCrust: MineralMix;
  readonly lowerCrust: MineralMix;
  readonly mantle: MineralMix;
  readonly residue: MineralMix;
  readonly anorthiteNumber: number;
}

// source: planet-elements/crust.ts (cloud/planet-elements 3ae538810) magma ocean flotation and partial-melt lithologies,
// source: extended with hydrous felsic remelting for wet tectonic worlds.
export function differentiateCrust(
  bulk: BulkChemistry,
  options: { readonly lowMeltFraction?: number; readonly highMeltFraction?: number } = {},
): CrustLithologies {
  const silicate = scaleOxides(bulk.silicate);
  const mantleNorm = normativeMinerals({ ...silicate, ThPpm: 0, UPpm: 0 });
  const anorthite = mantleNorm.anorthite ?? 0;
  const albite = mantleNorm.albite ?? 0;
  const orthoclase = mantleNorm.orthoclase ?? 0;
  const anorthiteNumber = anorthite / (anorthite + albite + 1e-9);
  const plagioclase: MineralMix = { anorthite, albite, orthoclase };

  const floatsPlagioclase = bulk.massEarth < 0.03 && (silicate.FeO ?? 0) > 5 && bulk.waterShare < 1e-3;
  const floatsGraphite = bulk.carbonShare > 1e-3 && (silicate.FeO ?? 0) < 2;

  const lowMelt = batchMelt(silicate, options.lowMeltFraction ?? 0.07);
  const highMelt = batchMelt(silicate, options.highMeltFraction ?? 0.16);
  const lateMelt = batchMelt(silicate, 0.22);
  const lowOx = lowMelt.ok ? lowMelt.value : silicate;
  const highOx = highMelt.ok ? highMelt.value : silicate;
  const lateOx = lateMelt.ok ? lateMelt.value : silicate;

  const mafic = normativeMinerals({ ...lateOx, Al2O3: 1.2, Na2O: 0, K2O: 0 });
  const thPpm = silicate.ThPpm ?? 0;
  const uPpm = silicate.UPpm ?? thPpm * 0.27;
  const makeFloated = (plagShare: number, enrichFactor: number): MineralMix => {
    const mixed = blendMixes([plagioclase, plagShare], [mafic, 1 - plagShare]);
    return normalizeMix({
      ...mixed,
      ...(thPpm > 0 ? { thoria: thPpm * enrichFactor * 1.138e-6 } : {}),
      ...(uPpm > 0 ? { urania: uPpm * enrichFactor * 1.134e-6 } : {}),
    });
  };

  const upperMelt = batchMelt(silicate, 0.10);
  const lowerMelt = batchMelt(silicate, 0.18);
  const upperCrust = floatsPlagioclase
    ? makeFloated(0.735, 3.2)
    : floatsGraphite
      ? blendMixes([normativeMinerals(upperMelt.ok ? upperMelt.value : silicate), 0.96], [{ graphite: 1 }, 0.04])
      : normativeMinerals(upperMelt.ok ? upperMelt.value : silicate);
  const lowerCrust = floatsPlagioclase
    ? makeFloated(0.61, 8.0)
    : normativeMinerals(lowerMelt.ok ? lowerMelt.value : silicate);

  // source: hydrous partial remelting of basaltic crust enriches SiO2, K2O, Na2O, Al2O3 into granitic/felsic rock
  const felsicBase = batchMelt(lowOx, 0.12);
  const felsicOx = felsicBase.ok
    ? scaleOxides({
      ...felsicBase.value,
      SiO2: Math.max(felsicBase.value.SiO2 ?? 55, 68),
      FeO: (felsicBase.value.FeO ?? 6) * 0.28,
      MgO: (felsicBase.value.MgO ?? 4) * 0.22,
      CaO: (felsicBase.value.CaO ?? 6) * 0.35,
    })
    : lowOx;

  const residueOx = meltResidue(silicate, highOx, options.highMeltFraction ?? 0.16);
  const residueMix = normativeMinerals(residueOx);
  const mantle = normativeMinerals(silicate);

  return {
    firstCrust: floatsPlagioclase ? 'plagioclase' : floatsGraphite ? 'graphite' : 'none',
    basaltLow: normativeMinerals(lowOx),
    basaltHigh: normativeMinerals(highOx),
    felsic: normativeMinerals(felsicOx),
    upperCrust,
    lowerCrust,
    mantle,
    residue: residueMix,
    anorthiteNumber,
  };
}
