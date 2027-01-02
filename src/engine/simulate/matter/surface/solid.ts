import { LOOSE_GRAINS } from '../families/grains';
import { NONE, type Bed, type MaterialRow, type Solid, type SolidBody, type SolidHeat, type Stuff } from '../../../../core/physics/matter/types';
import { failed, succeeded, type Result } from '../../../../core/result';
import { FAMILIES } from '../families/index';
import { recipeNamed } from '../specimens';
import type { SurfaceRecipe } from '../patterns';
import { LOOSE_RATTLE } from '../../../../core/physics/matter/substances/tables/numbers';
import { SUBSTANCES, hasSubstance, substance } from '../../../../core/physics/matter/substances/index';

export interface RoughSolid extends Solid { asperityM: number; looseShare: number; reliefM: number }
export interface GroundState { loadPa: number; wet: number; frozen: boolean }
export interface NoSuchMaterial { readonly kind: 'no-such-material'; readonly name: string }

const ICE = SUBSTANCES[substance('clear ice')]!.body;
const WATER_KG_M3 = 998, POLISHED_ASPERITY_M = 1e-4;
export const AS_IT_LIES: GroundState = { loadPa: 3e4, wet: 0, frozen: false };

type Parts = readonly { share: number; body: Solid }[];
// source: air goes through what lies side by side as current through resistors side by side.
function leaks(parts: Parts): { flowResistivityPaSM2?: number } {
  const all = parts.reduce((sum, p) => sum + p.share, 0), lets = parts.reduce((sum, p) => sum + (p.body.flowResistivityPaSM2 ? p.share / p.body.flowResistivityPaSM2 : 0), 0) / all;
  return lets > 0 ? { flowResistivityPaSM2: 1 / lets } : {};
}

// source: heat held adds by mass. PRIOR: heat led and expansion by share, side by side; the expansion of a mix is known only where that of every part is.
function heatOf(parts: Parts): SolidHeat {
  const sum = (of: (b: Solid) => number) => parts.reduce((all, p) => all + p.share * of(p.body), 0), all = sum(() => 1);
  return { heldJKgK: sum(b => b.densityKgM3 * b.heat.heldJKgK) / sum(b => b.densityKgM3), ledWMK: sum(b => b.heat.ledWMK) / all,
    ...parts.every(p => p.body.heat.expansionPerK !== undefined) && { expansionPerK: sum(b => b.heat.expansionPerK!) / all } };
}
// source: PRIOR: the parts that lie as beds give the bearing and the pieces by their shares, and only the share of a foot that stands on them rattles.
function bedOf(parts: Parts): Bed | null {
  const lying = parts.flatMap(({ share, body: { bed } }) => bed ? [{ share, bed }] : []), sum = (of: (b: Bed) => number) => lying.reduce((all, p) => all + p.share * of(p.bed), 0), all = sum(() => 1);
  if (!all) return null;
  return { bearingPa: sum(b => b.bearingPa) / all, pieceM: sum(b => b.pieceM) / all, rattleShare: sum(b => b.rattleShare) / parts.reduce((whole, p) => whole + p.share, 0),
    ...lying.every(p => p.bed.softensAtK !== undefined) && { softensAtK: sum(b => b.softensAtK!) / all } };
}

// source: Hill 1952, the mean of the stiffest (Voigt) and the softest (Reuss) way to lie side by side; each part's loss counts by the energy it holds in either.
function mixed(parts: Parts): Solid {
  const all = parts.reduce((sum, p) => sum + p.share, 0), mean = (of: (b: Solid) => number) => parts.reduce((sum, p) => sum + p.share * of(p.body), 0) / all;
  const stiffest = mean(b => b.youngPa), give = mean(b => 1 / b.youngPa), softest = 1 / give;
  const lossFactor = (mean(b => b.youngPa * b.lossFactor) + softest * mean(b => b.lossFactor / b.youngPa) / give) / (stiffest + softest);
  return { densityKgM3: mean(b => b.densityKgM3), youngPa: 0.5 * (stiffest + softest), poisson: mean(b => b.poisson), lossFactor, ...leaks(parts), heat: heatOf(parts), bed: bedOf(parts) };
}

// source: Mindlin 1949 with Hertz contacts, as in Mavko, Mukerji and Dvorkin, The Rock Physics Handbook 5.4; porosity 0.4 of a heap poured loose (Scott 1960) and 8.6 contacts a grain at it (Murphy 1982).
const PORES = 0.4, CONTACTS = 8.6;
// source: Kozeny 1927 and Carman 1937: 180 eta (1 - pores)^2 / (pores^3 d^2).
const AIR_PA_S = 1.81e-5, resistanceOf = (grainM: number) => 180 * AIR_PA_S * (1 - PORES) ** 2 / (PORES ** 3 * grainM ** 2);
// source: PRIOR, loss of dry gravel and sand at small swings, twice a damping ratio of 0.025 (Seed and others 1986, from memory).
const HEAP_LOSS = 0.05;
// source: PRIOR: a loose heap of hard grains under a foot, Terzaghi's gamma B N / 2 for 16 kN/m3, 0.15 m and 40; hard frozen ground; dry sand and gravel lead 0.2 to 0.4 W/(m K).
const HEAP_BEARING_PA = 5e4, FROZEN_BEARING_PA = 2e6, HEAP_LEADS_WMK = 0.3;
function heaped(grain: SolidBody, loadPa: number, grainM: number): SolidBody {
  const nu = grain.poisson, shear = grain.youngPa / (2 * (1 + nu)), packed = (CONTACTS * (1 - PORES) * shear / (Math.PI * (1 - nu))) ** 2 * loadPa;
  const bulkPa = Math.cbrt(packed / 18), shearPa = (5 - 4 * nu) / (5 * (2 - nu)) * Math.cbrt(1.5 * packed);
  return { densityKgM3: (1 - PORES) * grain.densityKgM3, youngPa: 9 * bulkPa * shearPa / (3 * bulkPa + shearPa), poisson: (3 * bulkPa - 2 * shearPa) / (2 * (3 * bulkPa + shearPa)),
    lossFactor: HEAP_LOSS, flowResistivityPaSM2: resistanceOf(grainM), looseHeap: true, heat: { ...grain.heat, ledWMK: HEAP_LEADS_WMK }, bed: { bearingPa: HEAP_BEARING_PA, pieceM: grainM, rattleShare: LOOSE_RATTLE }, grainDensityKgM3: grain.densityKgM3, source: grain.source };
}

function inWeather(body: SolidBody, state: GroundState): Solid {
  if (!body.looseHeap || state.wet <= 0) return body;
  const grainKgM3 = body.grainDensityKgM3 ?? body.densityKgM3, pores = 1 - body.densityKgM3 / grainKgM3;
  // source: air goes through the pores that water leaves as their share cubed (Corey 1954, taken at its simplest).
  // source: PRIOR: water between grains damps their rattle, up to three times the dry loss when the pores are full.
  const open = Math.max(1e-3, (1 - state.wet) ** 3), damp = { ...body, lossFactor: body.lossFactor * (1 + 2 * state.wet), densityKgM3: body.densityKgM3 + state.wet * pores * WATER_KG_M3, ...body.flowResistivityPaSM2 && { flowResistivityPaSM2: body.flowResistivityPaSM2 / open } };
  if (!state.frozen || grainKgM3 === ICE.densityKgM3) return damp;
  const cemented = mixed([{ share: 1 - pores, body: { ...body, youngPa: ICE.youngPa } }, { share: pores, body: ICE }]);
  return { ...damp, bed: body.bed && { ...body.bed, bearingPa: body.bed.bearingPa + state.wet * (FROZEN_BEARING_PA - body.bed.bearingPa) }, youngPa: body.youngPa + state.wet * (cemented.youngPa - body.youngPa), lossFactor: body.lossFactor + state.wet * (ICE.lossFactor - body.lossFactor) };
}

const UNDER_THE_COAT = 2, BETWEEN_THE_GRAINS = 3;
// source: what fills the pores of a heap and does not lie loose itself, as bitumen between stones, binds it into one body.
function binderOf(row: MaterialRow): SolidBody | undefined {
  if (row.form === LOOSE_GRAINS) return undefined;
  const between = row.sub[BETWEEN_THE_GRAINS]!, body = FAMILIES[row.family]?.id === 'grains' && between !== NONE ? SUBSTANCES[between]!.body : undefined;
  return body?.looseHeap || body?.bed ? undefined : body;
}
function piecesOf(row: SurfaceRecipe, binder: SolidBody | undefined): { share: number; body: SolidBody }[] {
  if (row.parent) return piecesOf(row.parent, binder);
  const under = row.sub[UNDER_THE_COAT]!;
  if (FAMILIES[row.family]?.id === 'coat' && under !== NONE) return [{ share: 1, body: SUBSTANCES[under]!.body }];
  const pieces = row.sub.flatMap((s, i) => s !== NONE && row.share[i]! > 0 && !(binder && i === BETWEEN_THE_GRAINS)
    ? [{ share: row.share[i]!, body: SUBSTANCES[s]!.body }] : []);
  if (!binder) return pieces;
  const grainWeight = pieces.reduce((total, piece) => total + piece.share, 0);
  return [...pieces.map(piece => ({ ...piece, share: (1 - PORES) * (piece.share / grainWeight) })), { share: PORES, body: binder }];
}

export function solidOf(row: MaterialRow, state: GroundState = AS_IT_LIES): RoughSolid {
  const grains = FAMILIES[row.family]?.id === 'grains', binder = binderOf(row);
  const pieces = piecesOf(row, binder), bedded = pieces.some(p => p.body.looseHeap);
  const poured = (body: SolidBody): SolidBody => { const heap = heaped(body, state.loadPa, row.piece.length); return bedded ? { ...heap, flowResistivityPaSM2: undefined } : heap; };
  const lying = pieces.map(({ share, body }) => ({ share, body: grains && !binder && !body.looseHeap ? poured(body) : body })), all = lying.reduce((sum, p) => sum + p.share, 0);
  const looseShare = lying.reduce((sum, p) => sum + (p.body.looseHeap ? p.share : 0), 0) / all;
  const mix = mixed(lying.map(({ share, body }) => ({ share, body: inWeather(body, state) })));
  // source: PRIOR: where a material is laid in grains, its pieces are what breaks free.
  const bed = mix.bed && grains && row.piece.length > 0 ? { ...mix.bed, pieceM: row.piece.length } : mix.bed;
  return { reliefM: grains ? Math.hypot(row.reliefM, row.piece.depth) : row.reliefM, ...mix, bed, looseShare, asperityM: Math.max(POLISHED_ASPERITY_M, grains ? row.piece.length : row.reliefM / row.rough) };
}

export const solidFrom = (stuff: Stuff, state: GroundState = AS_IT_LIES): Result<RoughSolid, NoSuchMaterial> => typeof stuff === 'string' ? solidNamed(stuff, state) : succeeded(solidOf(stuff, state));

export function solidNamed(name: string, state: GroundState = AS_IT_LIES): Result<RoughSolid, NoSuchMaterial> {
  const recipe = recipeNamed(name, 1);
  if (recipe) return succeeded(solidOf(recipe, state));
  if (!hasSubstance(name)) return failed({ kind: 'no-such-material', name });
  const { body } = SUBSTANCES[substance(name)]!;
  return succeeded({ ...mixed([{ share: 1, body: inWeather(body, state) }]), looseShare: Number(body.looseHeap), reliefM: 0, asperityM: POLISHED_ASPERITY_M });
}
