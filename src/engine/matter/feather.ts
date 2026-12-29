/**
 * The colour of feathers, horn and bare skin of birds from amounts of pigment: Kubelka and Munk's thick layer, absorption over the scattering of clean white barbs at 550 nm.
 * From photoreal/tools/objects/birds/src/pigment.rs (cloud/birds 8f97d1fe). The shape of melanin's fall is measured (search summary there), its slopes, the edges of the carotenoids and
 * the strength of the gloss are from memory or by eye.
 */
export interface Dose { /** Dark and rusty melanin. */ dark: number; rust: number; /** Yellow and red carotenoid. */ yellow: number; red: number; /** Ordered pores that throw back a band round `peak`, nm; with a film: share of the barbules that hold it. */ blue: number; peak: number; /** Optical thickness of the layer over the barbules, nm; 0: none. */ film: number }
const edge = (nm: number, e: number, w: number) => 1 / (1 + Math.exp((nm - e) / w)), hump = (nm: number, at: number, w: number) => Math.exp(-(((nm - at) / w) ** 2));
/** Share of light sent back by a thick coat at a wavelength, nm. */
export function sentByFeather(d: Dose, nm: number): number {
  const x = nm - 550, k = 0.022 + 0.05 * edge(nm, 395, 14) + d.dark * Math.exp(-x * 0.0036) + d.rust * Math.min(12, Math.exp(-x * 0.0145)) + d.yellow * edge(nm, 512, 11) + d.red * edge(nm, 584, 9) + 0.1 * hump(nm, 1450, 60) + 0.25 * hump(nm, 1940, 60);
  const a = k / (1 + (d.film > 0 ? 0 : d.blue) * 6 * hump(nm, d.peak, 52));
  return 1 + a - Math.sqrt(a * a + 2 * a);
}
/** Mirror share, seen straight on, of a stack of melanin rods whose first order lies at `peak` nm. Past the first order it sends back next to nothing. */
export function glossOfStack(peak: number, nm: number): number { const turn = Math.max(Math.PI, 2 * Math.PI * peak / nm), a = 0.22, b = 0.28; return 0.42 * ((a * a + b * b + 2 * a * b * Math.cos(turn)) / (a + b) ** 2) ** 5; }

const none: Dose = { dark: 0, rust: 0, yellow: 0, red: 0, blue: 0, peak: 470, film: 0 };
/** What every coat is mixed from, at doses past which more changes little. The order is that of the shader's list. */
export const FEATHERS = { white: none, dark: { ...none, dark: 26 }, rust: { ...none, dark: 0.3, rust: 9 }, yellow: { ...none, yellow: 6 }, red: { ...none, yellow: 5, red: 6 }, blue: { ...none, dark: 0.5, blue: 1 } } as const satisfies Record<string, Dose>;
/** First order of the stacks, nm, evenly apart. Twin: STACK in fauna/bird.wgsl. */
export const STACKS = [630, 570, 510, 450, 390] as const;
const NM = [360, 400, 430, 460, 490, 520, 550, 580, 610, 640, 670, 700, 760, 850, 1000, 1250, 1450, 1650, 1940, 2200, 5000, 9000];
/** Past 2 um hair and feather alike take most in. */
const far = (nm: number) => nm > 2000 ? 0.12 : 1;
export const featherSubstance = (f: keyof typeof FEATHERS) => ({ um: NM.map(x => x / 1000), sent: NM.map(nm => sentByFeather(FEATHERS[f], nm) * far(nm)) });
/** As a metal is written, whose index gives just this mirror: n = 1, k from the share. */
export const stackSubstance = (peak: number) => ({ um: NM.map(x => x / 1000), sent: [0], metal: { n: NM.map(() => 1), k: NM.map(nm => { const r = glossOfStack(peak, nm) + 0.002; return 2 * Math.sqrt(r / (1 - r)); }) } });

const SEEN = [440, 470, 500, 530, 560, 590, 620, 650], NAMES = Object.keys(FEATHERS) as (keyof typeof FEATHERS)[], OWN = NAMES.map(n => SEEN.map(nm => sentByFeather(FEATHERS[n], nm))), STEPS = 24;
/** Three of them at most, and their shares in STEPS parts, that come nearest to these doses in the visible. Compared by the root of the light, as eyes do. */
export function mixOf(d: Dose): { of: [number, number, number]; share: [number, number, number]; off: number } {
  const want = SEEN.map(nm => Math.sqrt(sentByFeather(d, nm)));
  let best = Infinity, of: [number, number, number] = [0, 1, 2], share: [number, number, number] = [1, 0, 0];
  for (let a = 0; a < 6; a++) for (let b = a + 1; b < 6; b++) for (let c = b + 1; c < 6; c++) for (let i = 0; i <= STEPS; i++) for (let j = 0; j <= STEPS - i; j++) {
    const p = i / STEPS, q = j / STEPS, r = 1 - p - q; let off = 0;
    for (let k = 0; k < SEEN.length && off < best; k++) off += (Math.sqrt(p * OWN[a]![k]! + q * OWN[b]![k]! + r * OWN[c]![k]!) - want[k]!) ** 2;
    if (off < best) { best = off; of = [a, b, c]; share = [p, q, r]; }
  }
  return { of, share, off: Math.sqrt(best / SEEN.length) };
}
