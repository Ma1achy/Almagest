import { keyLength, type Key } from '../meter/key';

export type DarkRange = 'galaxy' | 'sky' | 'web';
export interface DarkObs {
  darkMatter?: boolean;
  darkMatterMix?: number;
  darkMatterRange?: DarkRange;
  darkMatterQuantity?: 'column' | 'squared' | 'contrast';
  darkMatterClumps?: boolean;
  darkMatterGas?: boolean;
  darkMatterPlace?: DarkPlace;
  darkMatterLegend?: boolean;
  darkMatterExposure?: boolean;
}
export type DarkPlace = 'field' | 'cluster' | 'collision';

/** Solar masses per square parsec. One range holds for every view until the user picks another. */
export const DARK_RANGES: Record<DarkRange, readonly [number, number]> = { galaxy: [.3, 3000], sky: [10, 3000], web: [.03, 300] };
/** Squared density along the ray, in 1e14 solar masses^2 per kpc^5. */
const SQUARED_RANGE = [1e-3, 1e4] as const;

export function darkSettings(o: DarkObs) {
  const mix = Math.min(1, Math.max(0, o.darkMatterMix ?? .5)), quantity = o.darkMatterQuantity ?? 'column', squared = quantity === 'squared';
  const [low, high] = squared ? SQUARED_RANGE : DARK_RANGES[o.darkMatterRange ?? 'galaxy'];
  return { mix, quantity, squared, web: o.darkMatterRange === 'web' && quantity === 'column', low, high, light: Math.min(1, 2*(1-mix)),
    dark: mix*(1+.88*(1-mix)), gas: o.darkMatterGas === false ? 0 : 1,
    legend: o.darkMatterLegend !== false && mix > 0 };
}
// source: ESTIMATE, judged by eye at 9, 100, 500 kpc (s)
export const darkShutter = (kpc: number) => Math.round(Math.min(40000, Math.max(900, 40000*(kpc/300)**.9)));
export const darkOnly = (o: DarkObs) => !!o.darkMatter && (o.darkMatterMix ?? .5) >= 1;


export const RAMP_SIZE = 1024;
export type RGB = [number, number, number];
export const encode = (x: number) => x <= .0031308 ? 12.92*x : 1.055*x**(1/2.4)-.055;
function oklch(L: number, C: number, h: number): RGB {
  const a = C*Math.cos(h*Math.PI/180), b = C*Math.sin(h*Math.PI/180);
  const l = (L+.3963377774*a+.2158037573*b)**3, m = (L-.1055613458*a-.0638541728*b)**3, s = (L-.0894841775*a-1.291485548*b)**3;
  return [4.0767416621*l-3.3077115913*m+.2309699292*s, -1.2684380046*l+2.6097574011*m-.3413193965*s, -.0041960863*l-.7034186147*m+1.707614701*s];
}
export function shown(L: number, C: number, h: number): RGB {
  let lo = 0, hi = C;
  const inside = (c: number) => oklch(L, c, h).every(x => x >= -1e-6 && x <= 1+1e-6);
  if (!inside(C)) for (let i = 0; i < 24; i++) { const c = (lo+hi)/2; if (inside(c)) lo = c; else hi = c; } else lo = C;
  return oklch(L, lo, h).map(x => Math.min(1, Math.max(0, encode(Math.min(1, Math.max(0, x)))))) as RGB;
}
// source: Ottosson, Oklab, 2020 (2021 matrices)
export const oklab = ([r, g, b]: RGB): RGB => {
  const [x, y, z] = [r, g, b].map(v => v <= .04045 ? v/12.92 : ((v+.055)/1.055)**2.4) as RGB;
  const l = Math.cbrt(.4122214708*x+.5363325363*y+.0514459929*z);
  const m = Math.cbrt(.2119034982*x+.6806995451*y+.1073969566*z);
  const s = Math.cbrt(.0883024619*x+.2817188376*y+.6299787005*z);
  return [.2104542553*l+.793617785*m-.0040720468*s, 1.9779984951*l-2.428592205*m+.4505937099*s, .0259040371*l+.7827717662*m-.808675766*s];
};
export const oklabLightness = (rgb: RGB) => oklab(rgb)[0];

export function darkRamp(t: number): RGB {
  const L = .985*t**1.18;
  return shown(L, .74*L*(1-L)**1.12, 288+24*t);
}
export function gasRamp(t: number): RGB {
  return shown(.8*t, .16*Math.sin(Math.PI*Math.min(1, .1+.8*t)), 40+38*t);
}


export function contrastRamp(t: number): RGB {
  const u = 2*t-1, a = Math.abs(u);
  return u < 0 ? shown(.13+.5*a, .1*a**.7, 200) : shown(.13+.82*a, .74*(.13+.82*a)*(1-(.13+.82*a))**1.12*Math.min(1, 4*a), 288+24*a);
}
export function darkKey(s: ReturnType<typeof darkSettings>, kpcPerDot: number, gas: boolean): Key {
  const at = (v: number) => Math.log1p(v/s.low)/Math.log1p(s.high/s.low), contrast = s.quantity === 'contrast';
  const marks = s.squared ? [{ at: 0, text: 'Low' }, { at: 1, text: 'High' }] : contrast ? [{ at: 0, text: 'Half' }, { at: .5, text: 'No change' }, { at: 1, text: '1.5 times' }]
    : [-2, -1, 0, 1, 2, 3].map(e => 10**e).filter(v => v >= s.low*.9 && v <= s.high).map(v => ({ at: at(v), text: String(+v.toPrecision(1)) }));
  return { title: s.squared ? 'Dark matter density squared' : contrast ? 'Dark matter, change from the smooth halo' : 'Dark matter',
    under: s.squared ? 'Shows clumps, not mass. Inferred' : s.web ? 'Inferred, not observed. 20 Mpc deep' : 'Inferred, not observed',
    strips: [{ colour: t => contrast ? contrastRamp(t).map(v => v*s.dark) : darkRamp(t*s.dark), marks, ...s.squared || contrast ? {} : { text: 'Suns per pc²' } }],
    ...gas && s.gas ? { spots: [{ colour: gasRamp(.8), text: 'Hot gas' }] } : {}, length: keyLength(kpcPerDot) };
}
