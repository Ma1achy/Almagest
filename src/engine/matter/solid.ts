import { NONE, type MaterialRow, type Solid, type SolidBody, type Stuff } from '../../core/matter-types';
import { failed, succeeded, type Result } from '../../core/result';
import { FAMILIES } from './families/index';
import { KINDS, type KindOfMatter } from './kinds';
import { SUBSTANCES, hasSubstance, substance } from './substances';

export interface RoughSolid extends Solid { asperityM: number; looseShare: number; reliefM: number }
export interface GroundState { loadPa: number; wet: number; frozen: boolean }
export interface NoSuchMaterial { readonly kind: 'no-such-material'; readonly name: string }

const ICE = SUBSTANCES[substance('clear ice')]!.body;
type Lying = Omit<SolidBody, 'heat' | 'bed'>;
const WATER_KG_M3 = 998, POLISHED_ASPERITY_M = 1e-4;
export const AS_IT_LIES: GroundState = { loadPa: 3e4, wet: 0, frozen: false };

// source: air goes through what lies side by side as current through resistors side by side.
function leaks(parts: readonly { share: number; body: Solid }[]): { flowResistivityPaSM2?: number } {
  const all = parts.reduce((sum, p) => sum + p.share, 0), lets = parts.reduce((sum, p) => sum + (p.body.flowResistivityPaSM2 ? p.share / p.body.flowResistivityPaSM2 : 0), 0) / all;
  return lets > 0 ? { flowResistivityPaSM2: 1 / lets } : {};
}

// source: Hill 1952, the mean of the stiffest (Voigt) and the softest (Reuss) way to lie side by side; each part's loss counts by the energy it holds in either.
function mixed(parts: readonly { share: number; body: Solid }[]): Solid {
  const all = parts.reduce((sum, p) => sum + p.share, 0), mean = (of: (b: Solid) => number) => parts.reduce((sum, p) => sum + p.share * of(p.body), 0) / all;
  const stiffest = mean(b => b.youngPa), give = mean(b => 1 / b.youngPa), softest = 1 / give;
  const lossFactor = (mean(b => b.youngPa * b.lossFactor) + softest * mean(b => b.lossFactor / b.youngPa) / give) / (stiffest + softest);
  return { densityKgM3: mean(b => b.densityKgM3), youngPa: 0.5 * (stiffest + softest), poisson: mean(b => b.poisson), lossFactor, ...leaks(parts) };
}

// source: Mindlin 1949 with Hertz contacts, as in Mavko, Mukerji and Dvorkin, The Rock Physics Handbook 5.4; porosity 0.4 of a heap poured loose (Scott 1960) and 8.6 contacts a grain at it (Murphy 1982).
const PORES = 0.4, CONTACTS = 8.6;
// source: Kozeny 1927 and Carman 1937: 180 eta (1 - pores)^2 / (pores^3 d^2).
const AIR_PA_S = 1.81e-5, resistanceOf = (grainM: number) => 180 * AIR_PA_S * (1 - PORES) ** 2 / (PORES ** 3 * grainM ** 2);
// source: PRIOR, loss of dry gravel and sand at small swings, twice a damping ratio of 0.025 (Seed and others 1986, from memory).
const HEAP_LOSS = 0.05;
function heaped(grain: SolidBody, loadPa: number, grainM: number): Lying {
  const nu = grain.poisson, shear = grain.youngPa / (2 * (1 + nu)), packed = (CONTACTS * (1 - PORES) * shear / (Math.PI * (1 - nu))) ** 2 * loadPa;
  const bulkPa = Math.cbrt(packed / 18), shearPa = (5 - 4 * nu) / (5 * (2 - nu)) * Math.cbrt(1.5 * packed);
  return { densityKgM3: (1 - PORES) * grain.densityKgM3, youngPa: 9 * bulkPa * shearPa / (3 * bulkPa + shearPa), poisson: (3 * bulkPa - 2 * shearPa) / (2 * (3 * bulkPa + shearPa)),
    lossFactor: HEAP_LOSS, flowResistivityPaSM2: resistanceOf(grainM), looseHeap: true, grainDensityKgM3: grain.densityKgM3, source: grain.source };
}

function inWeather(body: Lying, state: GroundState): Solid {
  if (!body.looseHeap || state.wet <= 0) return body;
  const grainKgM3 = body.grainDensityKgM3 ?? body.densityKgM3, pores = 1 - body.densityKgM3 / grainKgM3;
  // source: air goes through the pores that water leaves as their share cubed (Corey 1954, taken at its simplest).
  const open = Math.max(1e-3, (1 - state.wet) ** 3), damp = { ...body, densityKgM3: body.densityKgM3 + state.wet * pores * WATER_KG_M3, ...body.flowResistivityPaSM2 && { flowResistivityPaSM2: body.flowResistivityPaSM2 / open } };
  if (!state.frozen || grainKgM3 === ICE.densityKgM3) return damp;
  const cemented = mixed([{ share: 1 - pores, body: { ...body, youngPa: ICE.youngPa } }, { share: pores, body: ICE }]);
  return { ...damp, youngPa: body.youngPa + state.wet * (cemented.youngPa - body.youngPa), lossFactor: body.lossFactor + state.wet * (ICE.lossFactor - body.lossFactor) };
}

const UNDER_THE_COAT = 2;
function piecesOf(row: MaterialRow): { share: number; body: SolidBody }[] {
  const under = row.sub[UNDER_THE_COAT]!;
  if (FAMILIES[row.family]?.id === 'coat' && under !== NONE) return [{ share: 1, body: SUBSTANCES[under]!.body }];
  return row.sub.flatMap((s, i) => s !== NONE && row.share[i]! > 0 ? [{ share: row.share[i]!, body: SUBSTANCES[s]!.body }] : []);
}

export function solidOf(row: MaterialRow, state: GroundState = AS_IT_LIES): RoughSolid {
  const grains = FAMILIES[row.family]?.id === 'grains';
  const pieces = piecesOf(row), bedded = pieces.some(p => p.body.looseHeap);
  const poured = (body: SolidBody): Lying => { const heap = heaped(body, state.loadPa, row.piece.length); return bedded ? { ...heap, flowResistivityPaSM2: undefined } : heap; };
  const lying = pieces.map(({ share, body }) => ({ share, body: grains && !body.looseHeap ? poured(body) : body })), all = lying.reduce((sum, p) => sum + p.share, 0);
  const looseShare = lying.reduce((sum, p) => sum + (p.body.looseHeap ? p.share : 0), 0) / all;
  return { reliefM: grains ? Math.hypot(row.reliefM, row.piece.depth) : row.reliefM, ...mixed(lying.map(({ share, body }) => ({ share, body: inWeather(body, state) }))), looseShare, asperityM: Math.max(POLISHED_ASPERITY_M, grains ? row.piece.length : row.reliefM / row.rough) };
}

export const solidFrom = (stuff: Stuff, state: GroundState = AS_IT_LIES): Result<RoughSolid, NoSuchMaterial> => typeof stuff === 'string' ? solidNamed(stuff, state) : succeeded(solidOf(stuff, state));

const isKind = (name: string): name is KindOfMatter => Object.hasOwn(KINDS, name);
export function solidNamed(name: string, state: GroundState = AS_IT_LIES): Result<RoughSolid, NoSuchMaterial> {
  if (isKind(name)) return succeeded(solidOf(KINDS[name](), state));
  if (!hasSubstance(name)) return failed({ kind: 'no-such-material', name });
  const { body } = SUBSTANCES[substance(name)]!;
  return succeeded({ ...mixed([{ share: 1, body: inWeather(body, state) }]), looseShare: Number(body.looseHeap), reliefM: 0, asperityM: POLISHED_ASPERITY_M });
}
