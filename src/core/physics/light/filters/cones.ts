import { observer } from '../cie';
import type { Bands } from '../emission/bands';
import curves from './filter-curves.json';

// The eye's three cone classes as transport bands. Any light through them,
// starlight or a single spectral line, has an exact CIE 1931 colour, which
// red, green and blue camera filters cannot give: [O III] at 500.7 nm falls
// almost wholly in F555W and would draw as pure display green.

export type Curve = { response: string; lnNorm: number; nuNorm: number; um: number[]; t: number[]; ha?: number };
type Mat3 = readonly (readonly number[])[];

export { observer };
export const CONES: Mat3 = [[.38971, .68898, -.07868], [-.22981, 1.1834, .04641], [0, 0, 1]];
const CONES_XYZ: Mat3 = [[1.9101968, -1.1121239, .2019080], [.3709501, .6290543, -.0000081], [0, 0, 1]];

// source: ESTIMATE, 23 Dec accepted look
export const HYDROGEN = [2.5, 5] as const;
export type Hydrogen = 1 | (typeof HYDROGEN)[number];

const lines = Array.from({length: 401}, (_, i) => .38 + .001*i);
const cones = CONES.map(row => {
  const f = (um: number) => Math.max(0, observer(1000*um).reduce((s, v, i) => s + v*row[i]!, 0));
  const t = lines.map(um => f(um)/um);
  let ln = 0, nu = 0, centre = 0;
  for (let i = 1; i < lines.length; i++) {
    const w = .5*(t[i]!+t[i-1]!)*Math.log(lines[i]!/lines[i-1]!), um = .5*(lines[i]!+lines[i-1]!);
    ln += w; nu += w/um; centre += w*um;
  }
  return { response: 'photon', lnNorm: ln, nuNorm: nu, um: lines, t, centre: centre/ln };
});

const NAMES = ['l', 'm', 's'] as const;
export type BandTriple = [string, string, string];
export const EYE_BANDS = NAMES.map(n => 'eye.'+n) as BandTriple;
export const eyeBands = (hydrogen: Hydrogen) => (hydrogen === 1 ? EYE_BANDS : NAMES.map(n => `eye.${n}+ha${hydrogen}`)) as BandTriple;

export const EYE_WAVELENGTHS_UM = cones.map(c => c.centre) as [number, number, number];

export const NATIVE_CURVES: Record<string, Curve> = { ...curves.bands as Record<string, Curve> };
cones.forEach((c, i) => {
  NATIVE_CURVES[EYE_BANDS[i]!] = c;
  for (const ha of HYDROGEN) NATIVE_CURVES[eyeBands(ha)[i]!] = { ...c, ha };
});

function onGrid(c: Curve, grid: readonly number[]): [number, number][] {
  const out = new Map<number, number>();
  for (let i = 1, j = 1; i < c.um.length; i++) {
    const um = .5*(c.um[i]!+c.um[i-1]!), w = .5*(c.t[i]!+c.t[i-1]!)*Math.log(c.um[i]!/c.um[i-1]!)/c.lnNorm;
    while (grid[j]! < um) j++;
    const f = (um-grid[j-1]!)/(grid[j]!-grid[j-1]!);
    out.set(j-1, (out.get(j-1) ?? 0) + w*(1-f));
    out.set(j, (out.get(j) ?? 0) + w*f);
  }
  return [...out].sort((a, b) => a[0]-b[0]);
}

export function coneShares(gridUm: readonly number[]): readonly (readonly number[])[] {
  return cones.map(({ t }) => {
    const weights = gridUm.map(um => t[Math.round(1000 * (um - lines[0]!))]! / um), sum = weights.reduce((a, b) => a + b, 0);
    return weights.map(weight => weight / sum);
  });
}

export const coneOf = (id: string) => Math.max(EYE_BANDS.indexOf(id), ...HYDROGEN.map(h => eyeBands(h).indexOf(id)));

export const throughCones = ({ filters }: Pick<Bands, 'filters'>) => !!filters?.length && filters.every(({ id }) => coneOf(id) >= 0);

export const CONE_PARTS = 5;

export function coneSamples(cone: number, parts: number): [um: number, weight: number][] {
  const { um, t, lnNorm } = cones[cone]!, out: [number, number][] = []; let have = 0, at = 0;
  for (let i = 1; i < um.length; i++) {
    const mid = .5*(um[i]!+um[i-1]!); let w = .5*(t[i]!+t[i-1]!)*Math.log(um[i]!/um[i-1]!)/lnNorm;
    while (w > 0) {
      const room = 1/parts-have, now = out.length === parts-1 ? w : Math.min(w, room); have += now; at += now*mid; w -= now;
      if (out.length < parts-1 && have >= 1/parts-1e-12) { out.push([at/have, have]); have = at = 0; }
    }
  }
  if (have > 0) out.push([at/have, have]);
  return out;
}

export function coneBands(grid: readonly number[]) {
  return [EYE_BANDS, ...HYDROGEN.map(eyeBands)].flatMap(ids => ids.map((id, i) => ({
    id, svoFilterId: '', effectiveWavelengthUm: cones[i]!.centre, pivotWavelengthUm: cones[i]!.centre,
    instrument: 'ideal', throughputKind: 'observer', response: 'photon' as const,
    weights: onGrid(cones[i]!, grid), zeroPoint: null,
  })));
}

export const CONE_XYZ: number[][] = CONES_XYZ.map(row => row.map((v, i) => v*cones[i]!.lnNorm));
