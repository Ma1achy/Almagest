// Views of the numbers: what the fields of a galaxy hold, instead of the light they send. Which quantities there are, in what
// units, what each phase of the gas and each group of stars gives to them, the colour scales and the legend. The columns are
// summed by the march's own walk of the tree (shaders/photometric/numbers.wgsl, gpu/numbers.ts).
import { ELEMENTS, alphaFePrior, composition, type Element } from '../physics/abundances';
import { params as p } from '../physics/data/params';
import { oh12 } from '../physics/gas/metallicity';
import { DIG_FRACTION, GAS_PARAM_VEC4, GAS_TABLE, HALPHA_UNIT } from '../physics/dust/gas-maps';
import { MSUN, M_H, PC, TAU_V_PER_H } from '../physics/spectrum/domain';
import { KAPPA_D } from '../physics/gas/metallicity';
import { stellarML } from '../physics/galaxy-model';
import type { GasProfiles } from '../physics/gas/profiles';
import { RADIATIVE_SPLAT_3D_FLOATS, SplatArchetype, SplatComponent, Word, metaArchetype, metaComponent } from '../generated/abi';
import { VolumeKind } from '../types';
import { half, youngClass } from '../volume/young-map';
import { darkRamp, shown, type RGB } from './dark-matter-look';

/** Where the gas is: its phases, as the gas maps part them (gas-maps.ts GAS_PHASES), and ionised gas. */
export const NUMBER_PHASES = ['all', 'molecular', 'atomic', 'cold', 'warm'] as const;
export type NumberPhase = typeof NUMBER_PHASES[number];
/** Elements: hydrogen, then those of physics/abundances.ts. */
export const NUMBER_ELEMENTS = ['H', ...ELEMENTS] as const;
export type NumberElement = typeof NUMBER_ELEMENTS[number];

export const NUMBERS = {
  gas: { label: 'Gas', unit: 'suns per pc²', low: .1, high: 300, note: 'hydrogen, helium and metals' },
  element: { label: 'Element', unit: 'atoms per cm²', low: 1e18, high: 1e23, note: '' },
  abundance: { label: 'Abundance', unit: '12 + log of atoms per hydrogen atom', low: 7.8, high: 9.2, linear: true, mean: true, note: 'mean over the gas on the ray' },
  metallicity: { label: 'Metallicity of the gas', unit: '12 + log O/H', low: 7.8, high: 9.2, linear: true, mean: true, note: 'mean over the gas on the ray' },
  density: { label: 'Density of the gas', unit: 'hydrogen atoms per cm³', low: .01, high: 100, mean: true, note: 'mean over the atoms on the ray, at the size of a pixel' },
  temperature: { label: 'Temperature of the gas', unit: 'K', low: 10, high: 1e4, mean: true, note: 'mean over the atoms on the ray' },
  ionised: { label: 'Ionised hydrogen', unit: 'emission measure, pc cm⁻⁶', low: .3, high: 3e4, note: 'density squared of the electrons, summed along the ray' },
  dust: { label: 'Dust', unit: 'suns per pc²', low: 1e-3, high: 3, note: '' },
  stars: { label: 'Stars', unit: 'suns per pc²', low: 1, high: 1e4, note: 'mass, with remnants' },
  mass: { label: 'Stars and gas', unit: 'suns per pc²', low: 1, high: 1e4, note: 'mass; without dark matter' },
  starAge: { label: 'Age of the stars', unit: 'billion years', low: .3, high: 13, mean: true, note: 'mean by mass' },
  starMetals: { label: 'Metals of the stars', unit: 'log over solar', low: -1, high: .4, linear: true, mean: true, note: 'mean by mass' },
} as const satisfies Record<string, { label: string; unit: string; low: number; high: number; note: string; linear?: boolean; mean?: boolean }>;
export type NumberId = keyof typeof NUMBERS;
/** One channel of a mix: what it sums, and in what colour it is shown. Only columns mix; means do not add up. */
export interface NumberPart { of: NumberId; element?: NumberElement; phase?: NumberPhase; low?: number; high?: number; colour?: RGB }
export type NumberRamp = 'embers' | 'sea' | 'violet' | 'grey' | 'rainbow' | 'two-sided';

export interface NumbersObs {
  /** Show a number in place of the light. Unset leaves every picture as it was. */
  numbers?: NumberId | 'mix';
  /** For `element` and `abundance`. */
  numbersElement?: NumberElement;
  /** Only gas of this phase. */
  numbersPhase?: NumberPhase;
  /** Atoms in the gas, in dust grains, or both. */
  numbersForm?: 'all' | 'gas' | 'dust';
  /** Up to three columns at once, each in its colour. */
  numbersMix?: NumberPart[];
  numbersRamp?: NumberRamp;
  /** Ends of the scale, in the quantity's unit; unset: the quantity's own. The scale never follows the camera. */
  numbersLow?: number; numbersHigh?: number;
  /** How much of the light stays under it: 0 none, 1 all of it (and the numbers half laid over). */
  numbersLight?: number;
  numbersLegend?: boolean;
  /** Pixels a ray is wide, 1 to 8. This bounds the cost: rays go as 1 / its square. */
  numbersDetail?: number;
}

/** A part with every choice made. */
export interface NumberChannel { of: NumberId; element: NumberElement; phase: NumberPhase; form: 'all' | 'gas' | 'dust'; low: number; high: number; colour: RGB; linear: boolean; mean: boolean; label: string; unit: string }
const MIX_COLOURS: RGB[] = [[1, .32, .2], [.25, .9, .45], [.3, .5, 1]];
const PHASE_LABEL: Record<NumberPhase, string> = { all: '', molecular: 'molecular', atomic: 'atomic', cold: 'cold atomic', warm: 'warm atomic' };
export const ELEMENT_NAMES: Record<NumberElement, string> = { H: 'Hydrogen', He: 'Helium', C: 'Carbon', N: 'Nitrogen', O: 'Oxygen', Ne: 'Neon', Mg: 'Magnesium', Si: 'Silicon', S: 'Sulphur', Ar: 'Argon', Fe: 'Iron' };
/** Solar 12 + log X/H, rounded: a colour scale for an element is centred on it. */
const TYPICAL: Record<NumberElement, number> = { H: 12, He: 11, C: 8.4, N: 7.8, O: 8.8, Ne: 8.1, Mg: 7.6, Si: 7.5, S: 7.1, Ar: 6.4, Fe: 7.5 };
const usesPhase = (of: NumberId) => !['stars', 'starAge', 'starMetals', 'ionised'].includes(of);

function channel(q: NumberPart, form: 'all' | 'gas' | 'dust', i: number): NumberChannel {
  const kind: { label: string; unit: string; low: number; high: number; linear?: boolean; mean?: boolean } = NUMBERS[q.of] ?? NUMBERS.gas, of = NUMBERS[q.of] ? q.of : 'gas';
  const element = q.element && NUMBER_ELEMENTS.includes(q.element) ? q.element : of === 'element' ? 'H' : 'O';
  const byElement = of === 'element' || of === 'abundance';
  const phase = usesPhase(of) && q.phase && NUMBER_PHASES.includes(q.phase) ? q.phase : 'all';
  // The same range for every element, moved by its usual share of the atoms, so that maps of two elements compare in shape.
  const shift = of === 'element' ? 10 ** (TYPICAL[element] - 12) : 1;
  let low = of === 'abundance' ? TYPICAL[element] - 1 : kind.low * shift, high = of === 'abundance' ? TYPICAL[element] + .5 : kind.high * shift;
  if (Number.isFinite(q.low) && (kind.linear || q.low! > 0)) low = q.low!;
  if (Number.isFinite(q.high) && q.high! > low) high = q.high!;
  if (!(high > low)) high = kind.linear ? low + 1 : 10 * low;
  const name = byElement ? `${ELEMENT_NAMES[element]}${of === 'abundance' ? ' abundance' : ''}` : kind.label;
  const label = [name, PHASE_LABEL[phase], byElement && element !== 'H' && form !== 'all' ? form === 'dust' ? 'in dust' : 'in the gas' : ''].filter(Boolean).join(', ');
  return { of, element, phase, form, low, high, colour: q.colour ?? MIX_COLOURS[i % 3]!, linear: !!kind.linear, mean: !!kind.mean, label, unit: kind.unit };
}

export function numbersSettings(o: NumbersObs) {
  const form = o.numbersForm ?? 'all', light = Math.min(1, Math.max(0, o.numbersLight ?? 0));
  // Means do not add up: a mix takes columns only.
  const parts = o.numbers === 'mix' ? (o.numbersMix?.length ? o.numbersMix : DEFAULT_MIX).slice(0, 3).map((q, i) => channel(q, form, i)).filter(c => !c.mean)
    : o.numbers ? [channel({ of: o.numbers, element: o.numbersElement, phase: o.numbersPhase, low: o.numbersLow, high: o.numbersHigh }, form, 0)] : [];
  return { parts, mix: o.numbers === 'mix', ramp: o.numbersRamp ?? 'embers', light, share: 1 - .5 * light, legend: o.numbersLegend !== false,
    detail: Math.round(Math.min(8, Math.max(1, o.numbersDetail ?? 2))) };
}
export type NumbersSettings = ReturnType<typeof numbersSettings>;
/** Molecular gas in red, atomic in green, stars in blue. */
export const DEFAULT_MIX: NumberPart[] = [{ of: 'gas', phase: 'molecular' }, { of: 'gas', phase: 'atomic' }, { of: 'stars' }];

// ---------------------------------------------------------------- what a unit of dust depth stands for

/** Solar masses of hydrogen per pc² in one atom per cm². */
const SUNS_PER_ATOM = M_H * PC * PC / MSUN;
/** Phases of a sample, in numbers.wgsl: molecular, cold atomic, warm atomic, lifted by star formation, ionised (light, not dust). */
export const NM_PHASES = 5;
/**
 * Temperatures of the phases, K: the usual ones of the Milky Way (Ferriere 2001, table 1: molecular 10-20, cold atomic 50-100,
 * warm atomic 6000-10000; the lifted layer is taken for warm gas). The engine keeps no temperature of its own for neutral gas,
 * so a map of temperature shows where the phases are, not local heating.
 */
export const PHASE_KELVIN = [15, 80, 8000, 8000] as const;
/** Densities at which dust grains of the phases are weighed (abundances.ts depletionStrength), atoms per cm³. */
const PHASE_DENSITY = [100, 30, .3, .1] as const;
const holds = (phase: NumberPhase, i: number) => phase === 'all' || (phase === 'molecular' ? i === 0 : phase === 'cold' ? i === 1 : phase === 'warm' ? i >= 2 : i >= 1);

export interface NumbersGas { profiles: GasProfiles; kpcPerUnit: number; ep: number; params: Float32Array; hydrogen: Float32Array }
/**
 * What a unit of dust depth (tau_V) of each phase gives to each channel, at the gas block's radii: GAS_TABLE x NM_PHASES rows of
 * four. A mean takes two: x the value times the atoms, y the atoms. Density: x and y the atoms, the kernel multiplies by the
 * density it finds.
 */
export function gasWeights(g: NumbersGas, parts: readonly NumberChannel[]): Float32Array {
  const out = new Float32Array(4 * GAS_TABLE * NM_PHASES), last = 4 * (GAS_PARAM_VEC4 - 1);
  // Pairs of electron and proton meeting per second, over H-alpha light: 1.37e-12 erg a pair (Case B); alpha_B at 10,000 K.
  const pairs = g.params[last + 1]! * HALPHA_UNIT / 1.367e-12 / 2.585e-13, cm = g.kpcPerUnit * 1000 * PC;
  for (let i = 0; i < GAS_TABLE; i++) {
    const kpc = g.params[0]! * g.kpcPerUnit * Math.exp(g.params[1]! * (i + .5) / GAS_TABLE), oh = oh12(g.profiles, kpc);
    for (let f = 0; f < NM_PHASES; f++) {
      const at = 4 * (i * NM_PHASES + f);
      // Hydrogen per depth of the disc's dust, less the share that went up with the lifted layer (which counts by itself).
      const atoms = f === 4 ? 0 : g.hydrogen[i]! * (1 - g.ep) / TAU_V_PER_H * (f === 2 ? g.params[last + 2]! : 1);
      const made = f === 4 ? null : composition(oh, f < 2 ? 'cold' : 'warm', PHASE_DENSITY[f as 0]!, alphaFePrior(oh));
      const perAtom = (c: NumberChannel) => c.element === 'H' ? c.form === 'dust' ? 0 : 1 : made ? (c.form === 'gas' ? made.gas : c.form === 'dust' ? made.solid : made.total)[c.element as Element] : 0;
      parts.forEach((c, k) => {
        const inside = f < 4 && holds(c.phase, f);
        const put = (x: number, y = 0) => { out[at + k] = x; if (c.mean) out[at + 1] = y; };
        if (c.of === 'ionised') {
          // The two profiles have unit integral over the disc, and the sample hands in their sum by share of the light.
          if (f === 4) put(pairs / (cm * cm) / PC);
          return;
        }
        if (!inside) return;
        if (c.of === 'gas' || c.of === 'mass') put(atoms * p.helium * SUNS_PER_ATOM);
        else if (c.of === 'dust') put(1 / KAPPA_D);
        else if (c.of === 'element') put(atoms * perAtom(c));
        else if (c.of === 'abundance' || c.of === 'metallicity') put(atoms * perAtom(c.of === 'metallicity' ? { ...c, element: 'O' } : c), atoms);
        else if (c.of === 'temperature') put(atoms * PHASE_KELVIN[f as 0]!, atoms);
        else if (c.of === 'density') put(atoms, atoms);
      });
    }
  }
  return out;
}
/** Shares of the H-alpha light in regions and in the diffuse layer. */
export const IONISED_SHARES = [1 - DIG_FRACTION, DIG_FRACTION] as const;

// ---------------------------------------------------------------- stars

/** Mass (suns), mass times age (Gyr) and mass times metals (over solar) of each of the eight star populations of each galaxy, from the same records as their light (stellar-spectra.wgsl population_aged). */
export function starMasses(splats: Float32Array, count: number, galaxies: number): { mass: Float64Array; age: Float64Array; metals: Float64Array }[] {
  const words = new Uint32Array(splats.buffer, splats.byteOffset, splats.length);
  const out = Array.from({ length: Math.max(1, galaxies) }, () => ({ mass: new Float64Array(8), age: new Float64Array(8), metals: new Float64Array(8) }));
  for (let i = 0; i < count; i++) {
    const o = i * RADIATIVE_SPLAT_3D_FLOATS, amp = splats[o + Word.log_amp]!;
    if (!(amp > -16)) continue;
    const meta = words[o + Word.meta]!, kind = metaArchetype(meta), part = metaComponent(meta), seed = words[o + Word.seed_id]!, id = seed & 0xffffff;
    let pop = -1;
    if (kind === VolumeKind.CLUSTER && part === SplatComponent.CLUMP) pop = 5;
    else if (kind === VolumeKind.STELLAR && id < 500000) pop = part === SplatComponent.BULGE ? 0 : part === SplatComponent.HALO ? 1 : part === SplatComponent.BAR ? 2 : part === SplatComponent.DISC ? (id % 5 === 0 ? 4 : 3) : -1;
    if (pop < 0 || kind === SplatArchetype.HII_NEBULA) continue;
    const spec = words[o + Word.spec01]!, age = half(spec & 0xffff), z = half(spec >>> 16);
    pop = youngClass(pop, id, age);
    const g = out[Math.min(seed >>> 24, out.length - 1)]!;
    const mass = 1e6 * (amp > 20 ? amp : Math.log1p(Math.exp(amp))) * stellarML(age, z);
    g.mass[pop]! += mass; g.age[pop]! += mass * 10 ** (age - 9); g.metals[pop]! += mass * 10 ** z;
  }
  return out;
}
/** The populations' weights in place of their band light (the march's `peak` words), per pc² for lengths in scene units. */
export function starWeights(stars: ReturnType<typeof starMasses>, parts: readonly NumberChannel[], kpcPerUnit: number): Float32Array {
  const out = new Float32Array(256), area = (1000 * kpcPerUnit) ** 2;
  stars.slice(0, 4).forEach((g, s) => { for (let pop = 0; pop < 8; pop++) parts.forEach((c, k) => {
    const at = 32 * s + 8 + 3 * pop, m = g.mass[pop]! / area;
    if (c.of === 'stars' || c.of === 'mass') out[at + k] = m;
    else if (c.of === 'starAge') { out[at] = g.age[pop]! / area; out[at + 1] = m; }
    else if (c.of === 'starMetals') { out[at] = g.metals[pop]! / area; out[at + 1] = m; }
  }); });
  return out;
}
export const readsStars = (parts: readonly NumberChannel[]) => parts.some(c => ['stars', 'mass', 'starAge', 'starMetals'].includes(c.of));
export const readsGas = (parts: readonly NumberChannel[]) => parts.some(c => !['stars', 'starAge', 'starMetals'].includes(c.of));

// ---------------------------------------------------------------- scale and colour

/** What a channel shows for its two sums, in its unit; null where the ray met nothing. */
export function shownValue(c: NumberChannel, x: number, y: number): number | null {
  if (!c.mean) return x > 0 ? x : null;
  if (!(y > 0)) return null;
  const v = x / y;
  return c.of === 'abundance' || c.of === 'metallicity' ? 12 + Math.log10(v) : c.of === 'starMetals' ? Math.log10(v) : v;
}
/** 0 to 1 along the scale. */
export const scalePlace = (c: Pick<NumberChannel, 'low' | 'high' | 'linear'>, v: number) => c.linear ? (v - c.low) / (c.high - c.low) : Math.log(v / c.low) / Math.log(c.high / c.low);

/** Every ramp's lightness rises all the way, but `rainbow` (hue does the work, lightness still rises) and `two-sided` (darkest in the middle). */
export const NUMBER_RAMPS: Record<NumberRamp, (t: number) => RGB> = {
  embers: t => shown(.06 + .91 * t, .23 * Math.sin(Math.PI * (.12 + .8 * t)), 15 + 85 * t),
  sea: t => shown(.07 + .9 * t, .16 * Math.sin(Math.PI * (.12 + .82 * t)), 275 - 130 * t),
  violet: darkRamp,
  grey: t => shown(.04 + .94 * t, 0, 0),
  rainbow: t => shown(.28 + .62 * t, .2 * Math.sin(Math.PI * (.2 + .7 * t)), 300 - 230 * t),
  'two-sided': t => { const u = 2 * t - 1, a = Math.abs(u); return shown(.14 + .78 * a, .3 * a * (1 - .62 * a), u < 0 ? 235 : 45); },
};

/** Marks of a scale: powers of ten, or round steps of a linear one. */
export function scaleMarks(c: Pick<NumberChannel, 'low' | 'high' | 'linear'>): { at: number; text: string }[] {
  if (c.linear) {
    const span = c.high - c.low, step = span > 4 ? 1 : span > 1.2 ? .5 : .2, out = [];
    for (let k = Math.ceil(c.low / step - 1e-6); k * step <= c.high + 1e-6; k++) out.push({ at: scalePlace(c, k * step), text: String(+(k * step).toFixed(1)) });
    return out;
  }
  const a = Math.ceil(Math.log10(c.low) - 1e-6), b = Math.floor(Math.log10(c.high) + 1e-6), every = Math.max(1, Math.ceil((b - a) / 5)), out = [];
  for (let e = a; e <= b; e += every) out.push({ at: scalePlace(c, 10 ** e), text: e >= -2 && e <= 3 ? String(+(10 ** e).toFixed(2)) : `10${[...String(e)].map(d => '⁻⁰¹²³⁴⁵⁶⁷⁸⁹'['-0123456789'.indexOf(d)]).join('')}` });
  return out;
}

export const numbersLegend = (mix: boolean) => [380, mix ? 118 : 104] as const;
/** The legend: what is shown, its scale with marks and unit, and a length at the galaxy's distance. */
export function drawNumbersLegend(size: readonly [number, number], k: number, s: NumbersSettings, kpcPerPx: number) {
  const canvas = new OffscreenCanvas(size[0], size[1]), g = canvas.getContext('2d')!;
  g.scale(k, k);
  const font = (px: number, weight = 400) => { g.font = `${weight} ${px}px system-ui, "Helvetica Neue", Arial, sans-serif`; };
  const text = (t: string, x: number, y: number, alpha = .85) => { g.fillStyle = `rgba(255,255,255,${alpha})`; g.fillText(t, x, y); };
  g.shadowColor = 'rgba(0,0,0,.9)'; g.shadowBlur = 5 * k;
  const width = 240, x0 = 4;
  const bar = (y: number, h: number, colour: (t: number) => RGB) => {
    g.shadowBlur = 0;
    for (let i = 0; i < 2 * width; i++) { const c = colour(i / (2 * width - 1)).map(v => Math.round(255 * v)); g.fillStyle = `rgb(${c[0]},${c[1]},${c[2]})`; g.fillRect(x0 + i / 2, y, .75, h); }
    g.shadowBlur = 5 * k;
  };
  if (s.mix) {
    s.parts.forEach((c, i) => {
      const y = 14 + 29 * i;
      font(13, 600); text(c.label, 4, y, .94);
      bar(y + 5, 6, t => c.colour.map(v => v * t) as RGB);
      font(11); text(`${mark(c.low)} to ${mark(c.high)} ${c.unit}`, x0 + width + 6 > 250 ? 4 + g.measureText(c.label).width + 40 : 250, y, .7);
    });
  } else {
    const c = s.parts[0]!;
    font(15, 600); text(c.label, 4, 18, .94);
    font(12); text([c.unit, NUMBERS[c.of].note].filter(Boolean).join(' · '), 4, 36, .75);
    bar(46, 12, NUMBER_RAMPS[s.ramp]);
    font(12); g.textAlign = 'center';
    for (const m of scaleMarks(c)) { const x = x0 + width * m.at; g.fillStyle = 'rgba(255,255,255,.8)'; g.fillRect(x - .4, 58, .8, 4); text(m.text, Math.max(10, x), 74, .8); }
    g.textAlign = 'left';
  }
  const kpc = round(95 * k * kpcPerPx), px = kpc / kpcPerPx / k, y = size[1] / k - 12;
  g.fillStyle = 'rgba(255,255,255,.9)'; g.fillRect(x0, y, px, 1.5);
  font(12); text(kpc >= 1000 ? `${+(kpc / 1000).toPrecision(1)} Mpc` : kpc >= 1 ? `${+kpc.toPrecision(1)} kpc` : `${+(kpc * 1000).toPrecision(1)} pc`, x0 + px + 8, y + 5, .9);
  return canvas;
}
const mark = (v: number) => v >= 1e4 || v < .01 && v > 0 ? scaleMarks({ low: v, high: v, linear: false })[0]?.text ?? v.toExponential(0) : String(+v.toPrecision(2));
const round = (x: number) => { const p = 10 ** Math.floor(Math.log10(x)); return (x / p >= 5 ? 5 : x / p >= 2 ? 2 : 1) * p; };
