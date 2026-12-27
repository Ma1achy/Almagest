import curves from './data/light/filter-curves.json';

// The eye's three cone classes as transport bands. Any light through them,
// starlight or a single spectral line, has an exact CIE 1931 colour, which
// red, green and blue camera filters cannot give: [O III] at 500.7 nm falls
// almost wholly in F555W and would draw as pure display green.

export type Curve = { response: string; lnNorm: number; nuNorm: number; um: number[]; t: number[]; ha?: number };
type Mat3 = readonly (readonly number[])[];

// Colour-matching functions: the multi-lobe fit of Wyman, Sloan & Shirley (2013).
export function observer(nm: number): [number, number, number] {
  const g = (m: number, a: number, b: number) => Math.exp(-.5*((nm-m)*(nm < m ? a : b))**2);
  return [.362*g(442, .0624, .0374) + 1.056*g(599.8, .0264, .0323) - .065*g(501.1, .049, .0382),
    .821*g(568.8, .0213, .0247) + .286*g(530.9, .0613, .0322),
    1.217*g(437, .0845, .0278) + .681*g(459, .0385, .0725)];
}
// Hunt-Pointer-Estevez: XYZ to long, middle and short cones. No response is negative.
export const CONES: Mat3 = [[.38971, .68898, -.07868], [-.22981, 1.1834, .04641], [0, 0, 1]];
const CONES_XYZ: Mat3 = [[1.9101968, -1.1121239, .2019080], [.3709501, .6290543, -.0000081], [0, 0, 1]];

/**
 * How much stronger than the eye a look shows H-alpha and [N II]; 1 is the eye. The eye barely sees 656 nm, so an H II
 * region is a pale lilac to it. Published colour pictures add an H-alpha exposure to the red image; this is that exposure,
 * in the line's own hue. The galaxy pictures of 23 December were accepted at 5, with pink regions. At 2.5 the blue-green
 * core and the red rim of a nebula seen from near stay apart, and galaxies' regions turn lilac.
 */
export const HYDROGEN = [2.5, 5] as const;
export type Hydrogen = 1 | (typeof HYDROGEN)[number];

const lines = Array.from({length: 401}, (_, i) => .38 + .001*i);
const cones = CONES.map(row => {
  const f = (um: number) => Math.max(0, observer(1000*um).reduce((s, v, i) => s + v*row[i]!, 0));
  // CIE functions weight energy per wavelength, T weights f_nu per d ln(lambda).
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
/** The cones with hydrogen this much stronger. */
export const eyeBands = (hydrogen: Hydrogen) => (hydrogen === 1 ? EYE_BANDS : NAMES.map(n => `eye.${n}+ha${hydrogen}`)) as BandTriple;

export const EYE_WAVELENGTHS_UM = cones.map(c => c.centre) as [number, number, number];

/** Every band's native curve: the filter files and the cones. */
export const NATIVE_CURVES: Record<string, Curve> = { ...curves.bands as Record<string, Curve> };
cones.forEach((c, i) => {
  NATIVE_CURVES[EYE_BANDS[i]!] = c;
  for (const ha of HYDROGEN) NATIVE_CURVES[eyeBands(ha)[i]!] = { ...c, ha };
});

/** Shares of a curve on a log-spaced wavelength grid; exact for light linear between samples. */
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

/** Which cone a band is, or -1. */
export const coneOf = (id: string) => Math.max(EYE_BANDS.indexOf(id), ...HYDROGEN.map(h => eyeBands(h).indexOf(id)));

/** Wavelengths a cone is worked out at. From five on, the colours of ground, plants, snow and sea under the Sun change by less than a twentieth of what one wavelength gets wrong. */
export const CONE_PARTS = 5;

/**
 * A cone's curve as a few wavelengths with weights that add up to 1, for light that is worked out wavelength by wavelength. The curve is cut into parts of equal weight, and each stands
 * at its own mean: light that is flat comes out as it was, and so does light that runs straight across the curve.
 */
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

/** Registry entries of the cone bands, on the caller's spectral grid. */
export function coneBands(grid: readonly number[]) {
  return [EYE_BANDS, ...HYDROGEN.map(eyeBands)].flatMap(ids => ids.map((id, i) => ({
    id, svoFilterId: '', effectiveWavelengthUm: cones[i]!.centre, pivotWavelengthUm: cones[i]!.centre,
    instrument: 'ideal', throughputKind: 'observer', response: 'photon' as const,
    weights: onGrid(cones[i]!, grid), zeroPoint: null,
  })));
}

/** Band means through the cones to CIE XYZ. */
export const CONE_XYZ: number[][] = CONES_XYZ.map(row => row.map((v, i) => v*cones[i]!.lnNorm));
